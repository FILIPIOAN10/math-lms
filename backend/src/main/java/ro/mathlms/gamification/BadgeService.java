package ro.mathlms.gamification;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.gamification.GamificationDtos.BadgeDto;
import ro.mathlms.notification.NotificationService;
import ro.mathlms.notification.NotificationType;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.List;

/**
 * Gives and lists the badges (V89). {@link #award} is an INSERT ... ON CONFLICT DO NOTHING on (student, code, ref_key),
 * so a badge is earned once however many times or from however many places it is awarded; only the first time rings
 * the bell. It joins the caller's transaction (the grade, the review answer, the nightly estimate), so a rolled-back
 * action takes its badge with it.
 */
@Service
public class BadgeService {

    private final NamedParameterJdbcTemplate jdbc;
    private final NotificationService notifications;
    private final Clock clock;

    public BadgeService(NamedParameterJdbcTemplate jdbc, NotificationService notifications, Clock clock) {
        this.jdbc = jdbc;
        this.notifications = notifications;
        this.clock = clock;
    }

    /**
     * Gives the badge if the student does not have it yet; true when it is new. {@code refKey} null = a badge earned
     * once; {@code detail} (null = none) says what it was for.
     */
    @Transactional
    public boolean award(User student, BadgeCode code, String refKey, String detail) {
        if (student == null || student.getId() == null || student.isErased() || student.getRole() != Role.STUDENT) {
            return false;
        }
        String shortDetail = detail == null ? null : detail.length() > 200 ? detail.substring(0, 200) : detail;
        int inserted = jdbc.update("""
                INSERT INTO student_badges (student_id, code, ref_key, detail, earned_at)
                VALUES (:student, :code, :ref, :detail, :now)
                ON CONFLICT (student_id, code, ref_key) DO NOTHING
                """, new MapSqlParameterSource("student", student.getId())
                .addValue("code", code.name())
                .addValue("ref", refKey == null ? "" : refKey)
                .addValue("detail", shortDetail)
                .addValue("now", Timestamp.from(Instant.now(clock))));
        if (inserted == 0) {
            return false;
        }
        notifications.notify(student, NotificationType.BADGE_EARNED, "Insignă nouă: " + code.title(),
                shortDetail == null ? "Felicitări!" : shortDetail, "/progress");
        return true;
    }

    /** The student's badges, newest first. */
    @Transactional(readOnly = true)
    public List<BadgeDto> badges(Long studentId) {
        return jdbc.query("""
                SELECT code, detail, earned_at, seen_at FROM student_badges
                 WHERE student_id = :student ORDER BY earned_at DESC, id DESC
                """, new MapSqlParameterSource("student", studentId),
                (rs, n) -> {
                    BadgeCode code = BadgeCode.valueOf(rs.getString("code"));
                    return new BadgeDto(code.name(), code.title(), rs.getString("detail"),
                            rs.getTimestamp("earned_at").toInstant(), rs.getTimestamp("seen_at") != null);
                });
    }

    /** The "Insignă nouă" card was shown: none of the student's badges is new any more. */
    @Transactional
    public int markSeen(Long studentId) {
        return jdbc.update("UPDATE student_badges SET seen_at = :now WHERE student_id = :student AND seen_at IS NULL",
                new MapSqlParameterSource("student", studentId).addValue("now", Timestamp.from(Instant.now(clock))));
    }
}
