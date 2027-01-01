package ro.mathlms.calendar;

import ro.mathlms.common.FrontendProperties;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.content.SchoolClass;
import ro.mathlms.content.SchoolClassRepository;
import ro.mathlms.studyplan.EnGoalService;
import ro.mathlms.studyplan.StudyPlanGenerator.Item;
import ro.mathlms.studyplan.StudyPlanGenerator.ItemType;
import ro.mathlms.studyplan.StudyPlanGenerator.Week;
import ro.mathlms.studyplan.StudyPlanService;
import ro.mathlms.user.Role;
import ro.mathlms.user.ConsentPolicy;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import static org.springframework.http.HttpStatus.BAD_REQUEST;
import static org.springframework.http.HttpStatus.NOT_FOUND;

/** Calendar event visibility and the revocable private feed link. Grades and attempt results are never included. */
@Service
public class CalendarService {
    static final ZoneId ZONE = ZoneId.of("Europe/Bucharest");
    private static final int MAX_RANGE_DAYS = 92;
    private final NamedParameterJdbcTemplate jdbc;
    private final UserRepository users;
    private final EnrollmentRepository enrollments;
    private final SchoolClassRepository classes;
    private final EnGoalService goalService;
    private final StudyPlanService planService;
    private final Clock clock;
    private final ConsentPolicy consentPolicy;
    private final String feedBaseUrl;
    private final SecureRandom random = new SecureRandom();

    public CalendarService(NamedParameterJdbcTemplate jdbc, UserRepository users, EnrollmentRepository enrollments,
                          SchoolClassRepository classes, EnGoalService goalService, StudyPlanService planService,
                          Clock clock, FrontendProperties frontend, ConsentPolicy consentPolicy) {
        this.jdbc = jdbc;
        this.users = users;
        this.enrollments = enrollments;
        this.classes = classes;
        this.goalService = goalService;
        this.planService = planService;
        this.clock = clock;
        this.consentPolicy = consentPolicy;
        this.feedBaseUrl = frontend.baseUrl().replaceAll("/$", "");
    }

    @Transactional(readOnly = true)
    public List<CalendarEventDto> events(String email, LocalDate from, LocalDate to, Long selectedChildId) {
        validateRange(from, to);
        User user = requireUser(email);
        List<CalendarEventDto> events = new ArrayList<>();
        if (user.getRole() == Role.STUDENT) {
            if (selectedChildId != null) throw new ResponseStatusException(BAD_REQUEST, "Doar un părinte alege al cui calendar îl vede.");
            addStudentEvents(events, List.of(new StudentContext(user, enrollments.findClassIdsByStudentId(user.getId()))), false, from, to);
            addExamDate(events, from, to);
        } else if (user.getRole() == Role.PARENT) {
            List<User> children = users.findByParentIdOrderByFullName(user.getId()).stream().filter(c -> !c.isErased()).toList();
            if (selectedChildId != null) {
                children = children.stream().filter(c -> c.getId().equals(selectedChildId)).toList();
                if (children.isEmpty()) throw new ResponseStatusException(NOT_FOUND);
            }
            List<StudentContext> contexts = children.stream()
                    .map(child -> new StudentContext(child, enrollments.findClassIdsByStudentId(child.getId())))
                    .toList();
            addStudentEvents(events, contexts, true, from, to);
            if (!contexts.isEmpty()) addExamDate(events, from, to);
        } else {
            List<Long> classIds = user.getRole() == Role.ADMIN ? classes.findCurrentIds()
                    : classes.findCurrentIdsOf(user.getId());
            addClassEvents(events, classIds, List.of(), Map.of(), Map.of(), from, to, false);
            addAnnouncementEvents(events, classIds, false, Map.of(), from, to);
            addExamDate(events, from, to);
        }
        return events.stream().filter(e -> !e.date().isBefore(from) && !e.date().isAfter(to))
                .sorted(Comparator.comparing(CalendarEventDto::date).thenComparing(e -> e.startsAt() == null ? Instant.MIN : e.startsAt())
                        .thenComparing(CalendarEventDto::title, String.CASE_INSENSITIVE_ORDER))
                .toList();
    }

    @Transactional(readOnly = true)
    public CalendarDtos.SubscriptionStatus subscriptionStatus(String email) {
        return new CalendarDtos.SubscriptionStatus(requireUser(email).getCalendarTokenHash() != null);
    }

    /** Issues a fresh high-entropy link; issuing again immediately revokes the old one. */
    @Transactional
    public CalendarDtos.SubscriptionLink issueSubscription(String email) {
        User user = requireUser(email);
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        user.setCalendarTokenHash(hash(token));
        return new CalendarDtos.SubscriptionLink(feedBaseUrl + "/api/calendar/feed/" + token + ".ics");
    }

    @Transactional
    public void revokeSubscription(String email) {
        requireUser(email).setCalendarTokenHash(null);
    }

    @Transactional(readOnly = true)
    public String feed(String token) {
        if (token == null || token.length() < 40 || token.length() > 60) throw new ResponseStatusException(NOT_FOUND);
        User user = users.findByCalendarTokenHash(hash(token)).filter(u -> !u.isErased() && !consentPolicy.stops(u))
                .orElseThrow(() -> new ResponseStatusException(NOT_FOUND));
        LocalDate today = LocalDate.now(clock.withZone(ZONE));
        List<CalendarEventDto> events = events(user.getEmail(), today, today.plusDays(MAX_RANGE_DAYS - 1), null).stream()
                .map(event -> event.url() == null || !event.url().startsWith("/") ? event
                        : new CalendarEventDto(event.id(), event.title(), event.description(), event.type(), event.startsAt(),
                                event.allDayDate(), feedBaseUrl + event.url(), event.className()))
                .toList();
        String name = user.getRole() == Role.PARENT ? "Math LMS · copiii mei" : "Math LMS · " + user.getFullName();
        return IcsCalendarWriter.write(name, clock.instant(), events);
    }

    private void addStudentEvents(List<CalendarEventDto> events, List<StudentContext> contexts, boolean parentView,
                                  LocalDate from, LocalDate to) {
        if (contexts.isEmpty()) return;
        List<Long> classIds = contexts.stream().flatMap(c -> c.classIds().stream()).distinct().toList();
        List<Long> studentIds = contexts.stream().map(c -> c.student().getId()).toList();
        Map<Long, String> studentNames = parentView ? contexts.stream().collect(
                java.util.stream.Collectors.toMap(c -> c.student().getId(), c -> c.student().getFullName())) : Map.of();
        Map<Long, List<String>> childrenByClass = new java.util.HashMap<>();
        if (parentView) contexts.forEach(context -> context.classIds().forEach(classId ->
                childrenByClass.computeIfAbsent(classId, ignored -> new ArrayList<>()).add(context.student().getFullName())));
        Map<Long, List<Long>> studentsByClass = new java.util.HashMap<>();
        contexts.forEach(context -> context.classIds().forEach(classId ->
                studentsByClass.computeIfAbsent(classId, ignored -> new ArrayList<>()).add(context.student().getId())));
        addClassEvents(events, classIds, studentIds, studentNames, studentsByClass, from, to, true);
        addAnnouncementEvents(events, classIds, parentView, childrenByClass.entrySet().stream().collect(
                java.util.stream.Collectors.toMap(Map.Entry::getKey, entry -> String.join(", ", entry.getValue()))), from, to);
        for (StudentContext context : contexts) {
            String childLabel = parentView ? context.student().getFullName() + " · " : "";
            String planUrl = context.student().getRole() == Role.STUDENT ? "/plan" : "/parent/children/" + context.student().getId() + "/plan";
            for (Week week : planService.planFor(context.student()).weeks()) {
                long weekDays = Math.max(1, Duration.between(week.start().atStartOfDay(ZONE), week.end().plusDays(1).atStartOfDay(ZONE)).toDays());
                for (int i = 0; i < week.items().size(); i++) {
                    Item item = week.items().get(i);
                    // Done already, or a practice still waiting for grile: no task that day (the plan says why).
                    if (item.done() || !item.available()) continue;
                    LocalDate day = week.start().plusDays(i % weekDays);
                    if (day.isBefore(from) || day.isAfter(to)) continue;
                    String title = childLabel + studyTaskTitle(item);
                    String description = item.title() == null ? "Planul de studiu până la Evaluarea Națională." : item.code() + " · " + item.title();
                    events.add(new CalendarEventDto("study-" + context.student().getId() + "-" + week.number() + "-" + i,
                            title, description, "STUDY_PLAN", null, day, planUrl, null));
                }
            }
        }
    }

    private void addClassEvents(List<CalendarEventDto> events, List<Long> classIds, List<Long> studentIds,
                                Map<Long, String> studentNames, Map<Long, List<Long>> studentsByClass,
                                LocalDate from, LocalDate to, boolean filterStudents) {
        if (classIds.isEmpty()) return;
        Instant fromInstant = from.atStartOfDay(ZONE).toInstant();
        Instant untilInstant = to.plusDays(1).atStartOfDay(ZONE).toInstant();
        // The teacher's view leaves out each student's Simulare EN (6.3): those are read on the student's page
        String recipientFilter = filterStudents ? " AND (NOT EXISTS (SELECT 1 FROM assignment_students target"
                + " WHERE target.assignment_id = a.id) OR EXISTS (SELECT 1 FROM assignment_students target"
                + " WHERE target.assignment_id = a.id AND target.student_id IN (:studentIds)))" : " AND NOT q.simulation";
        // A deadline moved for one student may fall in the range when the class's does not
        String ownDeadlineInRange = filterStudents ? " OR EXISTS (SELECT 1 FROM assignment_overrides o"
                + " WHERE o.assignment_id = a.id AND o.student_id IN (:studentIds) AND o.due_at >= :from AND o.due_at < :until)" : "";
        String sql = """
                SELECT a.id, a.school_class_id, q.title, c.name AS class_name, a.due_at, a.available_from, a.created_at,
                       (SELECT s.homework_id FROM assignment_student_quizzes s WHERE s.assignment_id = a.id LIMIT 1) AS homework_id,
                       (SELECT h.title FROM assignment_student_quizzes s JOIN differentiated_homework h ON h.id = s.homework_id
                         WHERE s.assignment_id = a.id LIMIT 1) AS homework_title,
                       array_remove(array_agg(ast.student_id), NULL) AS target_ids,""" + (filterStudents ? """
                       ARRAY(SELECT DISTINCT qt.student_id FROM quiz_attempts qt
                              WHERE qt.quiz_id = a.quiz_id AND qt.mode = 'TEST' AND qt.status <> 'IN_PROGRESS'
                                AND qt.started_at >= COALESCE(a.available_from, a.created_at)
                                AND qt.student_id IN (:studentIds)) AS handed_in_ids,
                       ARRAY(SELECT o.student_id FROM assignment_overrides o
                              WHERE o.assignment_id = a.id AND o.excused AND o.student_id IN (:studentIds)) AS excused_ids,
                       ARRAY(SELECT o.student_id FROM assignment_overrides o
                              WHERE o.assignment_id = a.id AND o.due_at IS NOT NULL AND o.student_id IN (:studentIds)
                              ORDER BY o.student_id) AS own_due_ids,
                       ARRAY(SELECT o.due_at FROM assignment_overrides o
                              WHERE o.assignment_id = a.id AND o.due_at IS NOT NULL AND o.student_id IN (:studentIds)
                              ORDER BY o.student_id) AS own_due_dates,""" : "") + """
                       (SELECT count(DISTINCT qt.student_id) FROM quiz_attempts qt
                         WHERE qt.quiz_id = a.quiz_id AND qt.mode = 'TEST' AND qt.status <> 'IN_PROGRESS'
                           AND qt.started_at >= COALESCE(a.available_from, a.created_at)
                           AND (NOT EXISTS (SELECT 1 FROM assignment_students target WHERE target.assignment_id = a.id)
                             OR EXISTS (SELECT 1 FROM assignment_students target WHERE target.assignment_id = a.id AND target.student_id = qt.student_id))) AS submitted_count,
                       CASE WHEN EXISTS (SELECT 1 FROM assignment_students target WHERE target.assignment_id = a.id)
                            THEN (SELECT count(*) FROM assignment_students target WHERE target.assignment_id = a.id)
                            ELSE (SELECT count(*) FROM enrollments e WHERE e.school_class_id = a.school_class_id) END AS audience_count
                  FROM assignments a JOIN quizzes q ON q.id = a.quiz_id
                  JOIN school_classes c ON c.id = a.school_class_id
                  LEFT JOIN assignment_students ast ON ast.assignment_id = a.id
                 WHERE a.school_class_id IN (:classIds) AND q.status = 'PUBLISHED'
                   AND ((a.due_at >= :from AND a.due_at < :until)
                     OR (COALESCE(a.available_from, a.created_at) >= :from AND COALESCE(a.available_from, a.created_at) < :until)
                """ + ownDeadlineInRange + ")" + recipientFilter + " GROUP BY a.id, q.title, c.name, a.due_at, a.available_from, a.created_at";
        MapSqlParameterSource params = new MapSqlParameterSource("classIds", classIds)
                .addValue("from", java.sql.Timestamp.from(fromInstant))
                .addValue("until", java.sql.Timestamp.from(untilInstant));
        if (filterStudents) params.addValue("studentIds", studentIds);
        // The teacher's view: a differentiated homework (7.2) is one homework for one student each; one deadline for it
        Map<Long, DifferentiatedDeadline> differentiated = new LinkedHashMap<>();
        jdbc.query(sql, params, rs -> {
            Long id = rs.getLong("id");
            Long classId = rs.getLong("school_class_id");
            String title = rs.getString("title");
            String className = rs.getString("class_name");
            java.sql.Timestamp due = rs.getTimestamp("due_at");
            java.sql.Timestamp open = rs.getTimestamp("available_from");
            long homeworkId = rs.getLong("homework_id");
            if (!filterStudents && !rs.wasNull()) {
                differentiated.computeIfAbsent(homeworkId, k -> new DifferentiatedDeadline(className))
                        .add(rs.getString("homework_title"), due.toInstant(), rs.getInt("submitted_count"),
                                rs.getInt("audience_count"));
                return;
            }
            Long[] targets = (Long[]) rs.getArray("target_ids").getArray();
            // Student and parent views: the students of this calendar the homework is for, minus the excused ones,
            // split into who still owes it and who already handed it in.
            List<Long> pending = List.of();
            List<Long> handedIn = List.of();
            Map<Long, Instant> ownDue = new java.util.HashMap<>();
            if (filterStudents) {
                Long[] ownIds = (Long[]) rs.getArray("own_due_ids").getArray();
                java.sql.Timestamp[] ownDates = (java.sql.Timestamp[]) rs.getArray("own_due_dates").getArray();
                for (int i = 0; i < ownIds.length; i++) ownDue.put(ownIds[i], ownDates[i].toInstant());
                List<Long> excused = Arrays.asList((Long[]) rs.getArray("excused_ids").getArray());
                List<Long> done = Arrays.asList((Long[]) rs.getArray("handed_in_ids").getArray());
                List<Long> audience = (targets.length > 0 ? Arrays.stream(targets).filter(studentIds::contains).toList()
                        : studentsByClass.getOrDefault(classId, List.of())).stream()
                        .distinct().filter(studentId -> !excused.contains(studentId)).toList();
                if (audience.isEmpty()) return;
                pending = audience.stream().filter(studentId -> !done.contains(studentId)).toList();
                handedIn = audience.stream().filter(done::contains).toList();
            }
            String submitted = filterStudents ? "" : " · " + rs.getInt("submitted_count") + "/" + rs.getInt("audience_count") + " au predat";
            if (open != null) {
                Instant at = open.toInstant();
                if (inside(at, from, to)) events.add(new CalendarEventDto("assignment-" + id + "-open",
                        prefix(pending, handedIn, studentNames) + "Se deschide: " + title,
                        details(pending, handedIn, studentNames, className) + submitted, "ASSIGNMENT_OPEN", at, null, "/quizzes", className));
            }
            Instant classDue = due.toInstant();
            if (!filterStudents) {
                if (inside(classDue, from, to)) events.add(new CalendarEventDto("assignment-" + id + "-due", "Predare: " + title,
                        "Clasa " + className + submitted, "ASSIGNMENT_DUE", classDue, null, "/quizzes", className));
                return;
            }
            // One deadline for the students who share it: the class's, or their own when the teacher moved it for them
            Map<Instant, List<Long>> byDeadline = Stream.concat(pending.stream(), handedIn.stream()).collect(
                    Collectors.groupingBy(studentId -> ownDue.getOrDefault(studentId, classDue), LinkedHashMap::new, Collectors.toList()));
            List<Long> stillOwe = pending;
            byDeadline.forEach((dueAt, group) -> {
                if (!inside(dueAt, from, to)) return;
                List<Long> owing = group.stream().filter(stillOwe::contains).toList();
                List<Long> done = group.stream().filter(studentId -> !stillOwe.contains(studentId)).toList();
                // The same id wherever the one deadline moves, so a subscribed calendar moves the event too
                String eventId = "assignment-" + id + "-due" + (byDeadline.size() == 1 || dueAt.equals(classDue) ? "" : "-" + dueAt.getEpochSecond());
                events.add(new CalendarEventDto(eventId, prefix(owing, done, studentNames) + (owing.isEmpty() ? "Predat: " : "Predare: ") + title,
                        details(owing, done, studentNames, className), owing.isEmpty() ? "ASSIGNMENT_DONE" : "ASSIGNMENT_DUE",
                        dueAt, null, "/quizzes", className));
            });
        });
        differentiated.forEach((homeworkId, d) -> {
            if (inside(d.dueAt, from, to)) events.add(new CalendarEventDto("differentiated-" + homeworkId + "-due",
                    "Predare: " + d.title, "Clasa " + d.className + " · temă diferențiată · " + d.submitted + "/"
                    + d.audience + " au predat", "ASSIGNMENT_DUE", d.dueAt, null,
                    "/admin/teme-diferentiate/" + homeworkId, d.className));
        });
    }

    /** One differentiated homework's per-student homeworks in the teacher's calendar, added up into one deadline. */
    private static final class DifferentiatedDeadline {
        private final String className;
        private String title;
        private Instant dueAt;
        private int submitted;
        private int audience;

        private DifferentiatedDeadline(String className) {
            this.className = className;
        }

        private void add(String homeworkTitle, Instant due, int handedIn, int students) {
            title = homeworkTitle;
            dueAt = dueAt == null || due.isBefore(dueAt) ? due : dueAt;
            submitted += handedIn;
            audience += students;
        }
    }

    /** "Ana · ": who the event is about, those still owing the homework first; nothing in a student's own calendar. */
    private static String prefix(List<Long> owing, List<Long> handedIn, Map<Long, String> studentNames) {
        String who = names(owing.isEmpty() ? handedIn : owing, studentNames);
        return who.isEmpty() ? "" : who + " · ";
    }

    private static String details(List<Long> owing, List<Long> handedIn, Map<Long, String> studentNames, String className) {
        String details = prefix(owing, handedIn, studentNames) + "Clasa " + className;
        if (owing.isEmpty() || handedIn.isEmpty() || studentNames.isEmpty()) return details;
        return details + " · " + names(handedIn, studentNames) + (handedIn.size() == 1 ? " a predat" : " au predat");
    }

    /** "Ana, Ion" for a parent's children; empty for a student's own calendar (no names map). */
    private static String names(List<Long> studentIds, Map<Long, String> studentNames) {
        return String.join(", ", studentIds.stream().map(studentNames::get).filter(Objects::nonNull).toList());
    }

    private void addAnnouncementEvents(List<CalendarEventDto> events, List<Long> classIds, boolean readersOnly,
                                       Map<Long, String> childNamesByClass, LocalDate from, LocalDate to) {
        if (classIds.isEmpty()) return;
        String visibility = readersOnly ? " AND a.visible_to_parents = TRUE" : "";
        Instant lower = from.atStartOfDay(ZONE).toInstant();
        Instant upper = to.plusDays(1).atStartOfDay(ZONE).toInstant();
        jdbc.query("""
                SELECT a.id, a.school_class_id, a.body, c.name AS class_name, a.event_at, a.expires_at
                  FROM class_announcements a JOIN school_classes c ON c.id = a.school_class_id
                 WHERE a.school_class_id IN (:classIds) AND
                       ((a.event_at >= :from AND a.event_at < :until) OR (a.expires_at >= :from AND a.expires_at < :until))
                """ + visibility,
                new MapSqlParameterSource("classIds", classIds)
                        .addValue("from", java.sql.Timestamp.from(lower))
                        .addValue("until", java.sql.Timestamp.from(upper)), rs -> {
                    String body = rs.getString("body").strip().replaceAll("\\s+", " ");
                    String shortText = body.length() <= 90 ? body : body.substring(0, 89).stripTrailing() + "…";
                    String className = rs.getString("class_name");
                    String childPrefix = readersOnly && childNamesByClass.containsKey(rs.getLong("school_class_id"))
                            ? childNamesByClass.get(rs.getLong("school_class_id")) + " · " : "";
                    String description = "Clasa " + className + " · " + body;
                    java.sql.Timestamp eventAt = rs.getTimestamp("event_at");
                    java.sql.Timestamp expiresAt = rs.getTimestamp("expires_at");
                    if (eventAt != null && inside(eventAt.toInstant(), from, to)) {
                        events.add(new CalendarEventDto("announcement-" + rs.getLong("id"), childPrefix + "Anunț: " + shortText,
                                description, "ANNOUNCEMENT", eventAt.toInstant(), null, "/anunturi", className));
                    }
                    if (expiresAt != null && inside(expiresAt.toInstant(), from, to)) {
                        events.add(new CalendarEventDto("announcement-expiry-" + rs.getLong("id"), childPrefix + "Expiră anunțul: " + shortText,
                                description, "ANNOUNCEMENT", expiresAt.toInstant(), null, "/anunturi", className));
                    }
                });
    }

    private void addExamDate(List<CalendarEventDto> events, LocalDate from, LocalDate to) {
        goalService.examDate().filter(d -> !d.isBefore(from) && !d.isAfter(to)).ifPresent(date ->
                events.add(new CalendarEventDto("en-exam-" + date, "Evaluarea Națională", "Data examenului național.",
                        "EN_EXAM", null, date, "/plan", null)));
    }

    private static String studyTaskTitle(Item item) {
        String chapter = item.title() == null ? "" : " · " + item.title();
        return switch (item.type()) {
            case LESSON -> "Plan EN: Lecție" + chapter;
            case PRACTICE -> "Plan EN: Exerciții" + chapter;
            case MINI_TEST -> "Plan EN: Test scurt" + chapter;
            case MOCK -> "Plan EN: Test complet";
            case REVIEW -> "Plan EN: Recapitulare";
        };
    }

    private static boolean inside(Instant instant, LocalDate from, LocalDate to) {
        LocalDate day = instant.atZone(ZONE).toLocalDate();
        return !day.isBefore(from) && !day.isAfter(to);
    }

    private void validateRange(LocalDate from, LocalDate to) {
        if (from == null || to == null || to.isBefore(from) || ChronoUnit.DAYS.between(from, to) >= MAX_RANGE_DAYS) {
            throw new ResponseStatusException(BAD_REQUEST, "Alege un interval de cel mult un an.");
        }
    }

    private User requireUser(String email) {
        return users.findByEmail(email).filter(u -> !u.isErased()).orElseThrow(() -> new ResponseStatusException(NOT_FOUND));
    }

    private static String hash(String token) {
        try {
            return java.util.HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }

    private record StudentContext(User student, List<Long> classIds) {
    }
}
