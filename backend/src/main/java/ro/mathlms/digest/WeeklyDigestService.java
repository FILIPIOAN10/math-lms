package ro.mathlms.digest;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.notification.NotificationService;
import ro.mathlms.notification.NotificationType;
import ro.mathlms.outbox.OutboxEventPublisher;
import ro.mathlms.outbox.OutboxEventTypes;
import ro.mathlms.user.ConsentPolicy;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;
import tools.jackson.databind.ObjectMapper;

import java.sql.Date;
import java.time.Clock;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.TemporalAdjusters;
import java.util.List;
import java.util.Optional;

/**
 * Keeps and hands out the weekly summaries (V90). {@link #publish} builds the week, keeps it once (INSERT ... ON
 * CONFLICT DO NOTHING on student + week, so a second run rings nothing), rings the bell of the student and their
 * parent, and - only with {@code app.notifications.weekly-digest.enabled=true} and for those who did not switch it
 * off - queues the emails in the outbox, in the same transaction.
 */
@Service
public class WeeklyDigestService {

    private final NamedParameterJdbcTemplate jdbc;
    private final WeeklyDigestBuilder builder;
    private final NotificationService notifications;
    private final OutboxEventPublisher outbox;
    private final ObjectMapper json;
    private final Clock clock;
    private final boolean emails;
    private final UserRepository userRepository;
    private final EnrollmentRepository enrollments;
    private final ConsentPolicy consentPolicy;

    public WeeklyDigestService(NamedParameterJdbcTemplate jdbc, WeeklyDigestBuilder builder,
                               NotificationService notifications, OutboxEventPublisher outbox, ObjectMapper json,
                               Clock clock, @Value("${app.notifications.weekly-digest.enabled:false}") boolean emails,
                               UserRepository userRepository, EnrollmentRepository enrollments,
                               ConsentPolicy consentPolicy) {
        this.userRepository = userRepository;
        this.enrollments = enrollments;
        this.consentPolicy = consentPolicy;
        this.jdbc = jdbc;
        this.builder = builder;
        this.notifications = notifications;
        this.outbox = outbox;
        this.json = json;
        this.clock = clock;
        this.emails = emails;
    }

    /** The Monday of the week that ended most recently (on a Monday, last week's). */
    public LocalDate lastWeekStart() {
        return lastWeekStart(clock);
    }

    static LocalDate lastWeekStart(Clock clock) {
        LocalDate today = Instant.now(clock).atZone(WeeklyDigestBuilder.ZONE).toLocalDate();
        return today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)).minusWeeks(1);
    }

    /**
     * Builds, keeps and announces one student's week; false when it was done already, or when there is nothing to say
     * about a student who left: every class of theirs in the archive and nothing worked on that week. A student
     * without the agreement for their account (V127) gets none.
     */
    @Transactional
    public boolean publish(User detached, LocalDate weekStart) {
        // Read again in this transaction: the job's list was loaded outside it, and the parent link is lazy.
        User student = userRepository.findById(detached.getId()).orElse(null);
        if (student == null || student.isErased() || consentPolicy.stops(student)) {
            return false;
        }
        WeeklyDigestDto digest = builder.build(student, weekStart);
        if (digest.quiet() && enrollments.hasOnlyArchivedClasses(student.getId())) {
            return false;
        }
        int kept = jdbc.update("""
                INSERT INTO weekly_digests (student_id, week_start, payload) VALUES (:s, :w, CAST(:p AS jsonb))
                ON CONFLICT (student_id, week_start) DO NOTHING
                """, new MapSqlParameterSource("s", student.getId()).addValue("w", Date.valueOf(weekStart))
                .addValue("p", json.writeValueAsString(digest)));
        if (kept == 0) {
            return false;
        }
        String week = DigestText.week(digest);
        if (digest.quiet()) {
            notifications.notify(student, NotificationType.WEEKLY_DIGEST, "O săptămână nouă",
                    "Săptămâna trecută a fost liniștită. Începe cu câteva întrebări azi.", "/saptamana");
        } else {
            notifications.notify(student, NotificationType.WEEKLY_DIGEST, "Săptămâna ta (" + week + ")",
                    DigestText.headline(digest), "/saptamana");
        }
        User parent = student.getParent();
        if (parent != null) {
            notifications.notify(parent, NotificationType.WEEKLY_DIGEST,
                    "Săptămâna lui " + student.getFullName() + " (" + week + ")", DigestText.headline(digest),
                    "/parent/children/" + student.getId() + "/saptamana");
        }
        if (emails) {
            if (student.isWeeklyDigestEnabled() && !digest.quiet()) {
                outbox.publish(OutboxEventTypes.WEEKLY_DIGEST_EMAIL,
                        new WeeklyDigestPayload(student.getId(), weekStart, WeeklyDigestPayload.Audience.STUDENT));
            }
            if (parent != null && !parent.isErased() && parent.isWeeklyDigestEnabled()) {
                outbox.publish(OutboxEventTypes.WEEKLY_DIGEST_EMAIL,
                        new WeeklyDigestPayload(student.getId(), weekStart, WeeklyDigestPayload.Audience.PARENT));
            }
        }
        return true;
    }

    /** The newest summary kept for the student, if any. */
    @Transactional(readOnly = true)
    public Optional<WeeklyDigestDto> latest(Long studentId) {
        return first(jdbc.query("""
                SELECT payload::text FROM weekly_digests WHERE student_id = :s ORDER BY week_start DESC LIMIT 1
                """, new MapSqlParameterSource("s", studentId), (rs, n) -> rs.getString(1)));
    }

    /** Every summary kept for the student, oldest first (the GDPR export). */
    @Transactional(readOnly = true)
    public List<WeeklyDigestDto> all(Long studentId) {
        return jdbc.query("SELECT payload::text FROM weekly_digests WHERE student_id = :s ORDER BY week_start",
                new MapSqlParameterSource("s", studentId), (rs, n) -> rs.getString(1)).stream()
                .map(text -> json.readValue(text, WeeklyDigestDto.class)).toList();
    }

    @Transactional(readOnly = true)
    public Optional<WeeklyDigestDto> of(Long studentId, LocalDate weekStart) {
        return first(jdbc.query("SELECT payload::text FROM weekly_digests WHERE student_id = :s AND week_start = :w",
                new MapSqlParameterSource("s", studentId).addValue("w", Date.valueOf(weekStart)),
                (rs, n) -> rs.getString(1)));
    }

    private Optional<WeeklyDigestDto> first(List<String> rows) {
        return rows.stream().findFirst().map(text -> json.readValue(text, WeeklyDigestDto.class));
    }
}
