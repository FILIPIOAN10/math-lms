package ro.mathlms.reports;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import ro.mathlms.audit.AuditAction;
import ro.mathlms.audit.AuditEvent;
import ro.mathlms.audit.AuditLog;
import ro.mathlms.content.ContentNotFoundException;
import ro.mathlms.content.Enrollment;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.content.SchoolClass;
import ro.mathlms.content.SchoolClassRepository;
import ro.mathlms.notification.NotificationService;
import ro.mathlms.notification.NotificationType;
import ro.mathlms.parent.ParentService;
import ro.mathlms.reports.ProgressReportDtos.ProgressReportDto;
import ro.mathlms.reports.ProgressReportDtos.ReportRowDto;
import ro.mathlms.reports.ProgressReportDtos.SentReportDto;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 7.4 Rapoarte pentru ședința cu părinții: the teacher's list and preview (live), the comment kept per student and
 * period, and "Trimite părinților" — every report of the class frozen as JSON ({@code data}) with the time it was sent,
 * then a bell for each parent. A parent reads only their own child's sent reports. Class access is checked by the
 * controller ({@code TeacherScope}); a student outside the class is a 404 here.
 */
@Service
public class ProgressReportService {

    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("dd.MM.yyyy");

    private final ProgressReportBuilder builder;
    private final NamedParameterJdbcTemplate jdbc;
    private final SchoolClassRepository classes;
    private final EnrollmentRepository enrollments;
    private final UserRepository users;
    private final ParentService parents;
    private final NotificationService notifications;
    private final AuditLog auditLog;
    private final ObjectMapper json;
    private final Clock clock;

    public ProgressReportService(ProgressReportBuilder builder, NamedParameterJdbcTemplate jdbc,
                                 SchoolClassRepository classes, EnrollmentRepository enrollments, UserRepository users,
                                 ParentService parents, NotificationService notifications, AuditLog auditLog,
                                 ObjectMapper json, Clock clock) {
        this.builder = builder;
        this.jdbc = jdbc;
        this.classes = classes;
        this.enrollments = enrollments;
        this.users = users;
        this.parents = parents;
        this.notifications = notifications;
        this.auditLog = auditLog;
        this.json = json;
        this.clock = clock;
    }

    // --- the teacher ---

    @Transactional(readOnly = true)
    public List<ReportRowDto> list(Long classId, LocalDate from, LocalDate to) {
        requirePeriod(from, to);
        requireClass(classId);
        Map<Long, Object[]> saved = new HashMap<>();
        jdbc.query("""
                select id, student_id, teacher_comment, shared_at, parent_seen_at from progress_reports
                 where school_class_id = :classId and period_from = :from and period_to = :to
                """, period(classId, from, to), rs -> {
            saved.put(rs.getLong("student_id"), new Object[]{rs.getLong("id"), rs.getString("teacher_comment"),
                    instant(rs, "shared_at"), instant(rs, "parent_seen_at")});
        });
        return students(classId).stream().map(student -> {
            Object[] row = saved.get(student.getId());
            return new ReportRowDto(student.getId(), student.getFullName(), row == null ? null : (Long) row[0],
                    row == null ? null : (String) row[1], row == null ? null : (Instant) row[2],
                    row == null ? null : (Instant) row[3]);
        }).toList();
    }

    @Transactional(readOnly = true)
    public ProgressReportDto preview(Long studentId, Long classId, LocalDate from, LocalDate to, Long teacherId) {
        requirePeriod(from, to);
        SchoolClass schoolClass = requireClass(classId);
        User student = requireEnrolled(studentId, classId);
        return builder.build(student, schoolClass, from, to, nameOf(teacherId), comment(studentId, classId, from, to), null);
    }

    @Transactional
    public void saveComment(Long studentId, Long classId, LocalDate from, LocalDate to, String comment) {
        requirePeriod(from, to);
        requireClass(classId);
        requireEnrolled(studentId, classId);
        String text = comment == null || comment.isBlank() ? null : comment.strip();
        jdbc.update("""
                insert into progress_reports (student_id, school_class_id, period_from, period_to, teacher_comment)
                values (:student, :classId, :from, :to, :comment)
                on conflict (student_id, school_class_id, period_from, period_to)
                do update set teacher_comment = excluded.teacher_comment
                """, period(classId, from, to).addValue("student", studentId).addValue("comment", text));
    }

    /** Freezes every report of the class for the period and rings each parent. Sending again replaces the copy sent. */
    @Transactional
    public int share(Long classId, LocalDate from, LocalDate to, Long teacherId) {
        requirePeriod(from, to);
        SchoolClass schoolClass = requireClass(classId);
        Instant now = clock.instant();
        String teacher = nameOf(teacherId);
        int sent = 0;
        for (User student : students(classId)) {
            ProgressReportDto report = builder.build(student, schoolClass, from, to, teacher,
                    comment(student.getId(), classId, from, to), now);
            Long reportId = jdbc.queryForObject("""
                    insert into progress_reports (student_id, school_class_id, period_from, period_to, data, shared_at, shared_by)
                    values (:student, :classId, :from, :to, cast(:data as jsonb), :now, :teacher)
                    on conflict (student_id, school_class_id, period_from, period_to)
                    do update set data = excluded.data, shared_at = excluded.shared_at, shared_by = excluded.shared_by,
                                  parent_seen_at = null
                    returning id
                    """, period(classId, from, to).addValue("student", student.getId())
                    .addValue("data", json.writeValueAsString(report)).addValue("now", Timestamp.from(now))
                    .addValue("teacher", teacherId), Long.class);
            User parent = student.getParent();
            if (parent != null) {
                notifications.notify(parent, NotificationType.REPORT_READY, "Raport pentru ședința cu părinții",
                        student.getFullName() + " · " + schoolClass.getName() + " · " + label(from, to),
                        "/parent/children/" + student.getId() + "/rapoarte/" + reportId);
            }
            sent++;
        }
        auditLog.record(AuditEvent.of(AuditAction.REPORTS_SHARED, classId, schoolClass.getName())
                .details(label(from, to) + " · " + sent + (sent == 1 ? " raport" : " rapoarte")));
        return sent;
    }

    // --- the parent ---

    @Transactional(readOnly = true)
    public List<SentReportDto> sentTo(String parentEmail, Long childId) {
        parents.ownChild(parentEmail, childId);
        return jdbc.query("""
                select r.id, c.name, r.period_from, r.period_to, r.shared_at
                  from progress_reports r join school_classes c on c.id = r.school_class_id
                 where r.student_id = :student and r.shared_at is not null
                 order by r.shared_at desc
                """, new MapSqlParameterSource("student", childId), (rs, n) -> new SentReportDto(rs.getLong("id"),
                rs.getString("name"), rs.getObject("period_from", LocalDate.class),
                rs.getObject("period_to", LocalDate.class), rs.getTimestamp("shared_at").toInstant()));
    }

    @Transactional(readOnly = true)
    public ProgressReportDto sentReport(String parentEmail, Long childId, Long reportId) {
        parents.ownChild(parentEmail, childId);
        List<ProgressReportDto> found = jdbc.query("""
                select data::text as data, parent_seen_at from progress_reports
                 where id = :id and student_id = :student and shared_at is not null and data is not null
                """, new MapSqlParameterSource("id", reportId).addValue("student", childId),
                (rs, n) -> json.readValue(rs.getString("data"), ProgressReportDto.class)
                        .withParentSeenAt(instant(rs, "parent_seen_at")));
        if (found.isEmpty()) {
            throw new ContentNotFoundException("ProgressReport", reportId);
        }
        return found.getFirst();
    }

    /** „Am văzut” on a sent report of their own child; pressed again, the first time stays. */
    @Transactional
    public void markSeen(String parentEmail, Long childId, Long reportId) {
        parents.ownChild(parentEmail, childId);
        int found = jdbc.update("""
                update progress_reports set parent_seen_at = coalesce(parent_seen_at, :now)
                 where id = :id and student_id = :student and shared_at is not null and data is not null
                """, new MapSqlParameterSource("id", reportId).addValue("student", childId)
                .addValue("now", Timestamp.from(clock.instant())));
        if (found == 0) {
            throw new ContentNotFoundException("ProgressReport", reportId);
        }
    }

    // --- the student's own data ---

    /** One report as it is stored; {@code sharedAt} and {@code report} null = not sent yet, only the comment. */
    public record StoredReport(String className, LocalDate from, LocalDate to, String teacherComment, Instant sharedAt,
                               Instant parentSeenAt, JsonNode report) {
    }

    /** GDPR Art. 15: every report about the student, sent or not, oldest period first. */
    @Transactional(readOnly = true)
    public List<StoredReport> storedFor(Long studentId) {
        return jdbc.query("""
                select c.name, r.period_from, r.period_to, r.teacher_comment, r.shared_at, r.parent_seen_at,
                       r.data::text as data
                  from progress_reports r join school_classes c on c.id = r.school_class_id
                 where r.student_id = :student
                 order by r.period_from, r.id
                """, new MapSqlParameterSource("student", studentId), (rs, n) -> {
            String data = rs.getString("data");
            return new StoredReport(rs.getString("name"), rs.getObject("period_from", LocalDate.class),
                    rs.getObject("period_to", LocalDate.class), rs.getString("teacher_comment"),
                    instant(rs, "shared_at"), instant(rs, "parent_seen_at"), data == null ? null : json.readTree(data));
        });
    }

    // --- helpers ---

    private static Instant instant(ResultSet rs, String column) throws SQLException {
        Timestamp at = rs.getTimestamp(column);
        return at == null ? null : at.toInstant();
    }

    private List<User> students(Long classId) {
        return enrollments.findBySchoolClassIdFetchStudent(classId).stream().map(Enrollment::getStudent)
                .filter(s -> !s.isErased())
                .sorted(Comparator.comparing(User::getFullName, String.CASE_INSENSITIVE_ORDER)).toList();
    }

    private SchoolClass requireClass(Long classId) {
        return classes.findById(classId).orElseThrow(() -> new ContentNotFoundException("SchoolClass", classId));
    }

    private User requireEnrolled(Long studentId, Long classId) {
        if (!enrollments.existsByStudentIdAndSchoolClassId(studentId, classId)) {
            throw new ContentNotFoundException("User", studentId);
        }
        return users.findById(studentId).orElseThrow(() -> new ContentNotFoundException("User", studentId));
    }

    private String comment(Long studentId, Long classId, LocalDate from, LocalDate to) {
        List<String> found = jdbc.query("""
                select teacher_comment from progress_reports
                 where student_id = :student and school_class_id = :classId and period_from = :from and period_to = :to
                """, period(classId, from, to).addValue("student", studentId), (rs, n) -> rs.getString(1));
        return found.isEmpty() ? null : found.getFirst();
    }

    private String nameOf(Long userId) {
        return userId == null ? null : users.findById(userId).map(User::getFullName).orElse(null);
    }

    private static MapSqlParameterSource period(Long classId, LocalDate from, LocalDate to) {
        return new MapSqlParameterSource("classId", classId).addValue("from", from).addValue("to", to);
    }

    private static void requirePeriod(LocalDate from, LocalDate to) {
        if (from == null || to == null || from.isAfter(to)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Perioada nu e bună: începutul e după sfârșit.");
        }
    }

    private static String label(LocalDate from, LocalDate to) {
        return from.format(DAY) + " – " + to.format(DAY);
    }
}
