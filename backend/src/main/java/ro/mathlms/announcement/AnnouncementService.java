package ro.mathlms.announcement;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import ro.mathlms.announcement.AnnouncementDtos.AnnouncementDto;
import ro.mathlms.announcement.AnnouncementDtos.AnnouncementRequest;
import ro.mathlms.announcement.AnnouncementDtos.TeacherAnnouncementDto;
import ro.mathlms.audit.AuditAction;
import ro.mathlms.audit.AuditEvent;
import ro.mathlms.audit.AuditLog;
import ro.mathlms.notification.NotificationService;
import ro.mathlms.notification.NotificationType;
import ro.mathlms.outbox.OutboxEventPublisher;
import ro.mathlms.outbox.OutboxEventTypes;
import ro.mathlms.quiz.QuizNotFoundException;
import ro.mathlms.teaching.TeacherScope;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

/**
 * 4.4: a teacher's announcements to a class. Readers are the class's students and - unless the teacher switched it
 * off - their linked parents; each sees the class's live announcements (not expired), pinned ones first, and marks one
 * read. Posting rings the bell for every reader (and queues an email each when the teacher asked for it); edits and
 * deletes ring nothing. The teacher's side goes through TeacherScope (their own classes only) and into the journal;
 * a reader asking for an announcement they cannot see gets the same 404 as one that does not exist.
 */
@Service
public class AnnouncementService {

    private static final int PREVIEW = 140;

    private final NamedParameterJdbcTemplate jdbc;
    private final TeacherScope scope;
    private final UserRepository users;
    private final NotificationService notifications;
    private final OutboxEventPublisher outbox;
    private final AuditLog audit;
    private final Clock clock;
    private final boolean emails;

    public AnnouncementService(NamedParameterJdbcTemplate jdbc, TeacherScope scope, UserRepository users,
                               NotificationService notifications, OutboxEventPublisher outbox, AuditLog audit,
                               Clock clock,
                               @Value("${app.notifications.announcements.enabled:true}") boolean emails) {
        this.jdbc = jdbc;
        this.scope = scope;
        this.users = users;
        this.notifications = notifications;
        this.outbox = outbox;
        this.audit = audit;
        this.clock = clock;
        this.emails = emails;
    }

    // ---- teacher ----

    @Transactional
    public TeacherAnnouncementDto create(Long classId, AnnouncementRequest request) {
        scope.requireClass(classId);
        String className = className(classId);
        GeneratedKeyHolder keys = new GeneratedKeyHolder();
        jdbc.update("""
                INSERT INTO class_announcements (school_class_id, author_id, body, pinned, visible_to_parents, expires_at, event_at)
                VALUES (:c, :a, :b, :p, :v, :e, :event)
                """, new MapSqlParameterSource("c", classId).addValue("a", scope.currentUserId())
                .addValue("b", request.body().strip()).addValue("p", request.pinned())
                .addValue("v", request.parents()).addValue("e", ts(request.expiresAt()))
                .addValue("event", ts(request.eventAt())), keys, new String[]{"id"});
        Long id = keys.getKey().longValue();

        List<User> readers = readers(classId, request.parents());
        String title = "Anunț nou · " + className;
        notifications.notifyMany(readers, NotificationType.ANNOUNCEMENT, title, preview(request.body()), "/anunturi");
        if (request.sendEmail() && emails) {
            for (User reader : readers) {
                outbox.publish(OutboxEventTypes.ANNOUNCEMENT_EMAIL, new AnnouncementEmailPayload(id, reader.getId()));
            }
        }
        audit.record(AuditEvent.of(AuditAction.ANNOUNCEMENT_POSTED, id, className)
                .details(readers.size() + (request.sendEmail() && emails ? " cititori, și pe email" : " cititori")));
        return teacherView(id);
    }

    @Transactional
    public TeacherAnnouncementDto update(Long id, AnnouncementRequest request) {
        Long classId = classOf(id);
        scope.requireClass(classId);
        jdbc.update("""
                UPDATE class_announcements SET body = :b, pinned = :p, visible_to_parents = :v, expires_at = :e,
                       event_at = :event,
                       updated_at = :now WHERE id = :id
                """, new MapSqlParameterSource("id", id).addValue("b", request.body().strip())
                .addValue("p", request.pinned()).addValue("v", request.parents())
                .addValue("e", ts(request.expiresAt())).addValue("event", ts(request.eventAt()))
                .addValue("now", Timestamp.from(clock.instant())));
        audit.record(AuditEvent.of(AuditAction.ANNOUNCEMENT_UPDATED, id, className(classId)));
        return teacherView(id);
    }

    @Transactional
    public void delete(Long id) {
        Long classId = classOf(id);
        scope.requireClass(classId);
        String className = className(classId);
        jdbc.update("DELETE FROM class_announcements WHERE id = :id", new MapSqlParameterSource("id", id));
        audit.record(AuditEvent.of(AuditAction.ANNOUNCEMENT_DELETED, id, className));
    }

    /** The class's announcements, newest first, expired ones included (marked), each with its read count. */
    @Transactional(readOnly = true)
    public List<TeacherAnnouncementDto> forClass(Long classId) {
        scope.requireClass(classId);
        return jdbc.query(TEACHER_SQL + " WHERE a.school_class_id = :c ORDER BY a.created_at DESC, a.id DESC",
                new MapSqlParameterSource("c", classId).addValue("now", Timestamp.from(clock.instant())), this::teacherRow);
    }

    // ---- readers ----

    /** The live announcements of the classes the student is in (not in the archive), pinned first, then newest. */
    @Transactional(readOnly = true)
    public List<AnnouncementDto> forStudent(String email) {
        User student = user(email);
        return jdbc.query(READER_SQL + """
                 WHERE a.school_class_id IN (SELECT e.school_class_id FROM enrollments e WHERE e.student_id = :sid)
                   AND c.archived_at IS NULL
                   AND (a.expires_at IS NULL OR a.expires_at > :now)
                 ORDER BY a.pinned DESC, a.created_at DESC, a.id DESC
                """, readerParams(student).addValue("sid", student.getId()), this::readerRow);
    }

    /** The live announcements meant for parents, of the classes the parent's children are in (not in the archive). */
    @Transactional(readOnly = true)
    public List<AnnouncementDto> forParent(String email) {
        User parent = user(email);
        return jdbc.query(READER_SQL + """
                 WHERE a.visible_to_parents AND c.archived_at IS NULL
                   AND a.school_class_id IN (SELECT e.school_class_id FROM enrollments e
                                             JOIN users s ON s.id = e.student_id WHERE s.parent_id = :pid)
                   AND (a.expires_at IS NULL OR a.expires_at > :now)
                 ORDER BY a.pinned DESC, a.created_at DESC, a.id DESC
                """, readerParams(parent).addValue("pid", parent.getId()), this::readerRow);
    }

    /** "Am citit": once per reader; an announcement the reader cannot see is not found. */
    @Transactional
    public void markRead(Long id, String email) {
        User reader = user(email);
        List<AnnouncementDto> visible = reader.getRole() == Role.PARENT ? forParent(email) : forStudent(email);
        if (visible.stream().noneMatch(a -> a.id().equals(id))) {
            throw new QuizNotFoundException("Announcement", id);
        }
        jdbc.update("""
                INSERT INTO announcement_reads (announcement_id, user_id, read_at) VALUES (:a, :u, :now)
                ON CONFLICT DO NOTHING
                """, new MapSqlParameterSource("a", id).addValue("u", reader.getId())
                .addValue("now", Timestamp.from(clock.instant())));
    }

    /** One announcement and its class, for the email handler (empty once deleted). */
    @Transactional(readOnly = true)
    public Optional<AnnouncementDto> one(Long id) {
        List<AnnouncementDto> rows = jdbc.query(READER_SQL + " WHERE a.id = :id",
                new MapSqlParameterSource("id", id).addValue("uid", -1L), this::readerRow);
        return rows.stream().findFirst();
    }

    /** GDPR export: what the user marked read. */
    @Transactional(readOnly = true)
    public List<Instant> readsOf(Long userId) {
        return jdbc.query("SELECT read_at FROM announcement_reads WHERE user_id = :u ORDER BY read_at",
                new MapSqlParameterSource("u", userId), (rs, n) -> rs.getTimestamp(1).toInstant());
    }

    // ---- helpers ----

    private static final String READER_SQL = """
        SELECT a.id, a.school_class_id, c.name AS class_name, u.full_name AS author_name, a.body, a.pinned,
               a.expires_at, a.event_at, a.created_at,
                   EXISTS (SELECT 1 FROM announcement_reads r WHERE r.announcement_id = a.id AND r.user_id = :uid) AS read
              FROM class_announcements a
              JOIN school_classes c ON c.id = a.school_class_id
              LEFT JOIN users u ON u.id = a.author_id
            """;

    private static final String TEACHER_SQL = """
        SELECT a.id, a.body, a.pinned, a.visible_to_parents, a.expires_at, a.event_at, a.created_at, a.updated_at,
                   (a.expires_at IS NOT NULL AND a.expires_at <= :now) AS expired,
                   (SELECT count(*) FROM announcement_reads r WHERE r.announcement_id = a.id) AS read_count,
                   (SELECT count(*) FROM enrollments e WHERE e.school_class_id = a.school_class_id)
                   + CASE WHEN a.visible_to_parents THEN
                       (SELECT count(DISTINCT s.parent_id) FROM enrollments e JOIN users s ON s.id = e.student_id
                         WHERE e.school_class_id = a.school_class_id AND s.parent_id IS NOT NULL)
                     ELSE 0 END AS audience_count
              FROM class_announcements a
            """;

    private MapSqlParameterSource readerParams(User reader) {
        return new MapSqlParameterSource("uid", reader.getId()).addValue("now", Timestamp.from(clock.instant()));
    }

    private AnnouncementDto readerRow(ResultSet rs, int n) throws SQLException {
        return new AnnouncementDto(rs.getLong("id"), rs.getLong("school_class_id"), rs.getString("class_name"),
                rs.getString("author_name"), rs.getString("body"), rs.getBoolean("pinned"),
                instant(rs, "expires_at"), instant(rs, "event_at"), instant(rs, "created_at"), rs.getBoolean("read"));
    }

    private TeacherAnnouncementDto teacherRow(ResultSet rs, int n) throws SQLException {
        return new TeacherAnnouncementDto(rs.getLong("id"), rs.getString("body"), rs.getBoolean("pinned"),
                rs.getBoolean("visible_to_parents"), instant(rs, "expires_at"), instant(rs, "event_at"), instant(rs, "created_at"),
                instant(rs, "updated_at"), rs.getBoolean("expired"), rs.getInt("read_count"),
                rs.getInt("audience_count"));
    }

    private TeacherAnnouncementDto teacherView(Long id) {
        return jdbc.query(TEACHER_SQL + " WHERE a.id = :id", new MapSqlParameterSource("id", id)
                .addValue("now", Timestamp.from(clock.instant())), this::teacherRow).getFirst();
    }

    /** The class's students and, when asked, their linked parents (each once), none erased. */
    private List<User> readers(Long classId, boolean parents) {
        List<Long> ids = new ArrayList<>(jdbc.queryForList("""
                SELECT u.id FROM enrollments e JOIN users u ON u.id = e.student_id
                 WHERE e.school_class_id = :c AND u.erased_at IS NULL
                """, new MapSqlParameterSource("c", classId), Long.class));
        if (parents) {
            ids.addAll(jdbc.queryForList("""
                    SELECT DISTINCT p.id FROM enrollments e JOIN users s ON s.id = e.student_id
                      JOIN users p ON p.id = s.parent_id
                     WHERE e.school_class_id = :c AND p.erased_at IS NULL
                    """, new MapSqlParameterSource("c", classId), Long.class));
        }
        return users.findAllById(ids);
    }

    private Long classOf(Long id) {
        return jdbc.query("SELECT school_class_id FROM class_announcements WHERE id = :id",
                        new MapSqlParameterSource("id", id), (rs, n) -> rs.getLong(1)).stream().findFirst()
                .orElseThrow(() -> new QuizNotFoundException("Announcement", id));
    }

    private String className(Long classId) {
        return jdbc.queryForObject("SELECT name FROM school_classes WHERE id = :c",
                new MapSqlParameterSource("c", classId), String.class);
    }

    private User user(String email) {
        return users.findByEmail(email).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    }

    static String preview(String body) {
        String flat = body.strip().replaceAll("\\s+", " ");
        return flat.length() <= PREVIEW ? flat : flat.substring(0, PREVIEW - 1).stripTrailing() + "…";
    }

    private static Timestamp ts(Instant instant) {
        return instant == null ? null : Timestamp.from(instant);
    }

    private static Instant instant(ResultSet rs, String column) throws SQLException {
        Timestamp t = rs.getTimestamp(column);
        return t == null ? null : t.toInstant();
    }
}
