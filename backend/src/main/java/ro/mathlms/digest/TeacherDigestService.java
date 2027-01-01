package ro.mathlms.digest;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.assignment.Assignment;
import ro.mathlms.assignment.AssignmentDtos.StudentStatusDto;
import ro.mathlms.assignment.AssignmentProgress.State;
import ro.mathlms.assignment.AssignmentRepository;
import ro.mathlms.assignment.AssignmentService;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.content.SchoolClass;
import ro.mathlms.content.SchoolClassRepository;
import ro.mathlms.digest.TeacherDigestDto.ClassWeek;
import ro.mathlms.digest.TeacherDigestDto.StudentRef;
import ro.mathlms.digest.TeacherDigestDto.WeakChapter;
import ro.mathlms.mastery.EnMasteryService;
import ro.mathlms.mastery.EnMasteryService.EnChapterRefDto;
import ro.mathlms.mastery.EnMasteryService.EnClassMasteryDto;
import ro.mathlms.mastery.MasteryDtos.CellDto;
import ro.mathlms.mastery.MasteryDtos.ChapterRefDto;
import ro.mathlms.mastery.MasteryDtos.ClassMasteryDto;
import ro.mathlms.mastery.MasteryDtos.StudentRowDto;
import ro.mathlms.mastery.MasteryService;
import ro.mathlms.notification.NotificationService;
import ro.mathlms.notification.NotificationType;
import ro.mathlms.outbox.OutboxEventPublisher;
import ro.mathlms.outbox.OutboxEventTypes;
import ro.mathlms.quiz.QuizStatus;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;
import tools.jackson.databind.ObjectMapper;

import java.sql.Date;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.TreeSet;

/**
 * The teacher's Monday summary: what the classes they teach now left behind last week. Kept once per teacher and week like
 * the students' ({@link WeeklyDigestService}): a second run rings nothing. The bell rings, and the email goes (when emails
 * are on and the teacher wants them), only about a week with something to do; the home page shows the others too.
 */
@Service
public class TeacherDigestService {

    /** With fewer answers than this a chapter's level says nothing about the class. */
    static final int MIN_ANSWERS = 3;

    private final NamedParameterJdbcTemplate jdbc;
    private final UserRepository users;
    private final SchoolClassRepository classes;
    private final EnrollmentRepository enrollments;
    private final AssignmentRepository assignmentRepository;
    private final AssignmentService assignments;
    private final MasteryService mastery;
    private final EnMasteryService enMastery;
    private final NotificationService notifications;
    private final OutboxEventPublisher outbox;
    private final ObjectMapper json;
    private final Clock clock;
    private final boolean emails;

    public TeacherDigestService(NamedParameterJdbcTemplate jdbc, UserRepository users, SchoolClassRepository classes,
                                EnrollmentRepository enrollments, AssignmentRepository assignmentRepository,
                                AssignmentService assignments, MasteryService mastery, EnMasteryService enMastery,
                                NotificationService notifications, OutboxEventPublisher outbox, ObjectMapper json, Clock clock,
                                @Value("${app.notifications.weekly-digest.enabled:false}") boolean emails) {
        this.jdbc = jdbc;
        this.users = users;
        this.classes = classes;
        this.enrollments = enrollments;
        this.assignmentRepository = assignmentRepository;
        this.assignments = assignments;
        this.mastery = mastery;
        this.enMastery = enMastery;
        this.notifications = notifications;
        this.outbox = outbox;
        this.json = json;
        this.clock = clock;
        this.emails = emails;
    }

    /** What is kept: the students by id. */
    record Kept(List<KeptClass> classes) {
        boolean nothingToDo() {
            return toGrade() == 0 && withoutHomework() == 0;
        }

        int toGrade() {
            return classes.stream().mapToInt(KeptClass::toGrade).sum();
        }

        /** Students, each counted once even when two classes miss their homework. */
        int withoutHomework() {
            return (int) classes.stream().flatMap(c -> c.noHomework().stream()).distinct().count();
        }
    }

    record KeptClass(Long classId, int toGrade, List<Long> noHomework, WeakChapter weakest) {
    }

    /** Builds, keeps and announces one teacher's week; false when it was done already or they teach no class now. */
    @Transactional
    public boolean publish(User detached, LocalDate weekStart) {
        User teacher = users.findById(detached.getId()).orElse(null);
        if (teacher == null || teacher.isErased()) {
            return false;
        }
        List<SchoolClass> taught = classes.findCurrentTaughtBy(teacher.getId()).stream().filter(c -> !c.isDemo()).toList();
        if (taught.isEmpty()) {
            return false;
        }
        Kept week = new Kept(taught.stream().map(c -> weekOf(c, teacher.getId(), weekStart)).toList());
        int kept = jdbc.update("""
                INSERT INTO teacher_digests (teacher_id, week_start, data) VALUES (:t, :w, CAST(:d AS jsonb))
                ON CONFLICT (teacher_id, week_start) DO NOTHING
                """, key(teacher.getId(), weekStart).addValue("d", json.writeValueAsString(week)));
        if (kept == 0) {
            return false;
        }
        if (!week.nothingToDo()) {
            notifications.notify(teacher, NotificationType.WEEKLY_DIGEST,
                    "Săptămâna trecută (" + DigestText.week(weekStart, weekStart.plusDays(6)) + ")",
                    DigestText.teacherHeadline(week.toGrade(), week.withoutHomework()), "/");
            if (emails && teacher.isWeeklyDigestEnabled()) {
                outbox.publish(OutboxEventTypes.TEACHER_DIGEST_EMAIL, new TeacherDigestPayload(teacher.getId(), weekStart));
            }
        }
        return true;
    }

    /** Last week's summary, as the teacher may see it now; empty before Monday's run (an older week is not shown). */
    @Transactional(readOnly = true)
    public Optional<TeacherDigestDto> latest(Long teacherId) {
        return of(teacherId, WeeklyDigestService.lastWeekStart(clock));
    }

    /** That week's summary: only the classes still taught, only the students still in them. */
    @Transactional(readOnly = true)
    public Optional<TeacherDigestDto> of(Long teacherId, LocalDate weekStart) {
        return jdbc.query("SELECT data::text FROM teacher_digests WHERE teacher_id = :t AND week_start = :w",
                        key(teacherId, weekStart), (rs, n) -> rs.getString(1)).stream().findFirst()
                .map(text -> named(json.readValue(text, Kept.class), teacherId, weekStart));
    }

    private TeacherDigestDto named(Kept week, Long teacherId, LocalDate weekStart) {
        Map<Long, KeptClass> byClass = new HashMap<>();
        week.classes().forEach(c -> byClass.put(c.classId(), c));
        List<ClassWeek> rows = classes.findCurrentTaughtBy(teacherId).stream()
                .filter(c -> byClass.containsKey(c.getId()))
                .map(c -> {
                    KeptClass kept = byClass.get(c.getId());
                    List<StudentRef> missing = kept.noHomework().isEmpty() ? List.of()
                            : enrollments.findBySchoolClassIdFetchStudent(c.getId()).stream()
                                    .map(e -> e.getStudent())
                                    .filter(s -> !s.isErased() && kept.noHomework().contains(s.getId()))
                                    .map(s -> new StudentRef(s.getId(), s.getFullName())).toList();
                    return new ClassWeek(c.getId(), c.getName(), kept.toGrade(), missing, kept.weakest());
                }).toList();
        return new TeacherDigestDto(weekStart, weekStart.plusDays(6), rows);
    }

    private KeptClass weekOf(SchoolClass schoolClass, Long teacherId, LocalDate weekStart) {
        Long classId = schoolClass.getId();
        return new KeptClass(classId, toGrade(classId, teacherId), withoutHomework(classId, weekStart), weakest(classId));
    }

    /** Papers waiting now: of the class's students, at a test of the class, given to it, or of the teacher for any class. */
    private int toGrade(Long classId, Long teacherId) {
        Integer count = jdbc.queryForObject("""
                SELECT count(*) FROM quiz_attempts a JOIN quizzes q ON q.id = a.quiz_id
                 WHERE a.status = 'SUBMITTED' AND a.mode = 'TEST'
                   AND EXISTS (SELECT 1 FROM enrollments e WHERE e.student_id = a.student_id AND e.school_class_id = :c)
                   AND (q.school_class_id = :c
                        OR EXISTS (SELECT 1 FROM assignments x WHERE x.quiz_id = q.id AND x.school_class_id = :c)
                        OR (q.school_class_id IS NULL AND q.teacher_id = :t))
                """, new MapSqlParameterSource("c", classId).addValue("t", teacherId), Integer.class);
        return count == null ? 0 : count;
    }

    /** Who had homework due that week (by their own deadline, when they have one) and handed in none of it. */
    private List<Long> withoutHomework(Long classId, LocalDate weekStart) {
        Instant from = weekStart.atStartOfDay(WeeklyDigestBuilder.ZONE).toInstant();
        Instant to = weekStart.plusDays(7).atStartOfDay(WeeklyDigestBuilder.ZONE).toInstant();
        TreeSet<Long> had = new TreeSet<>();
        TreeSet<Long> handedIn = new TreeSet<>();
        // A deadline moved for one student may fall in this week when the class's was in another
        Set<Long> movedHere = Set.copyOf(jdbc.queryForList("""
                SELECT DISTINCT o.assignment_id FROM assignment_overrides o JOIN assignments a ON a.id = o.assignment_id
                 WHERE a.school_class_id = :c AND NOT o.excused AND o.due_at >= :from AND o.due_at < :to
                """, new MapSqlParameterSource("c", classId).addValue("from", Timestamp.from(from))
                .addValue("to", Timestamp.from(to)), Long.class));
        for (Assignment homework : assignmentRepository.findAdminListByClassIdsFetched(List.of(classId))) {
            if (!within(homework.getDueAt(), from, to) && !movedHere.contains(homework.getId()) || homework.getQuiz().getStatus() != QuizStatus.PUBLISHED) {
                continue;
            }
            for (StudentStatusDto student : assignments.status(homework.getId())) {
                Instant due = student.ownDueAt() == null ? homework.getDueAt() : student.ownDueAt();
                if (student.excused() || !within(due, from, to)) {
                    continue;
                }
                had.add(student.studentId());
                if (student.state() == State.SUBMITTED || student.state() == State.GRADED) {
                    handedIn.add(student.studentId());
                }
            }
        }
        had.removeAll(handedIn);
        return List.copyOf(had);
    }

    private static boolean within(Instant at, Instant from, Instant to) {
        return at != null && !at.isBefore(from) && at.isBefore(to);
    }

    /** The class's lowest chapter, of its own books; of the EN chapters when those say nothing (most classes have none). */
    private WeakChapter weakest(Long classId) {
        ClassMasteryDto own = mastery.forClass(classId);
        WeakChapter weakest = weakest(own.chapters().stream().map(ChapterRefDto::title).toList(), own.students());
        if (weakest != null) {
            return weakest;
        }
        EnClassMasteryDto en = enMastery.forClass(classId);
        return weakest(en.chapters().stream().map(EnChapterRefDto::title).toList(), en.students());
    }

    /** The lowest mean of the students' levels; null when no chapter has enough answers. */
    private static WeakChapter weakest(List<String> chapters, List<StudentRowDto> students) {
        WeakChapter weakest = null;
        for (int i = 0; i < chapters.size(); i++) {
            int column = i;
            List<CellDto> cells = students.stream().map(s -> s.cells().get(column))
                    .filter(c -> Objects.nonNull(c.percent())).toList();
            if (cells.stream().mapToInt(CellDto::questions).sum() < MIN_ANSWERS) {
                continue;
            }
            int percent = (int) Math.round(cells.stream().mapToInt(CellDto::percent).average().orElse(0));
            if (weakest == null || percent < weakest.percent()) {
                weakest = new WeakChapter(chapters.get(i), percent);
            }
        }
        return weakest;
    }

    private static MapSqlParameterSource key(Long teacherId, LocalDate weekStart) {
        return new MapSqlParameterSource("t", teacherId).addValue("w", Date.valueOf(weekStart));
    }
}
