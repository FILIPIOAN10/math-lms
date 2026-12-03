package ro.mathlms.gamification;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.gamification.GamificationDtos.DailyGoalDto;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Set;

/**
 * The student's own daily goal (V89): N questions (5-50) or N minutes (5-60) a day, today being the school's day in
 * Bucharest. Today's count comes from {@link ActivityCounter}, so nothing extra is stored as the student works.
 */
@Service
public class DailyGoalService {

    public static final ZoneId ZONE = ZoneId.of("Europe/Bucharest");
    static final Set<String> KINDS = Set.of("QUESTIONS", "MINUTES");

    private final NamedParameterJdbcTemplate jdbc;
    private final ActivityCounter activity;
    private final Clock clock;

    public DailyGoalService(NamedParameterJdbcTemplate jdbc, ActivityCounter activity, Clock clock) {
        this.jdbc = jdbc;
        this.activity = activity;
        this.clock = clock;
    }

    /** Today's goal and progress; null when the student has not picked one. */
    @Transactional(readOnly = true)
    public DailyGoalDto today(Long studentId) {
        List<DailyGoalDto> rows = jdbc.query("SELECT kind, target FROM daily_goals WHERE student_id = :student",
                new MapSqlParameterSource("student", studentId),
                (rs, n) -> progress(studentId, rs.getString("kind"), rs.getInt("target")));
        return rows.isEmpty() ? null : rows.get(0);
    }

    /** Picks or changes the goal; a kind or target out of range is an {@link IllegalArgumentException} (400). */
    @Transactional
    public DailyGoalDto set(Long studentId, String kind, Integer target) {
        if (kind == null || !KINDS.contains(kind)) {
            throw new IllegalArgumentException("Obiectivul e în întrebări sau în minute.");
        }
        int max = kind.equals("QUESTIONS") ? 50 : 60;
        if (target == null || target < 5 || target > max) {
            throw new IllegalArgumentException("Obiectivul zilnic e între 5 și " + max
                    + (kind.equals("QUESTIONS") ? " de întrebări." : " de minute."));
        }
        jdbc.update("""
                INSERT INTO daily_goals (student_id, kind, target, updated_at) VALUES (:student, :kind, :target, :now)
                ON CONFLICT (student_id) DO UPDATE SET kind = EXCLUDED.kind, target = EXCLUDED.target,
                                                       updated_at = EXCLUDED.updated_at
                """, new MapSqlParameterSource("student", studentId).addValue("kind", kind).addValue("target", target)
                .addValue("now", Timestamp.from(Instant.now(clock))));
        return progress(studentId, kind, target);
    }

    private DailyGoalDto progress(Long studentId, String kind, int target) {
        LocalDate today = Instant.now(clock).atZone(ZONE).toLocalDate();
        Instant from = today.atStartOfDay(ZONE).toInstant();
        Instant to = today.plusDays(1).atStartOfDay(ZONE).toInstant();
        int done = (kind.equals("QUESTIONS") ? activity.questions(List.of(studentId), from, to)
                : activity.minutes(List.of(studentId), from, to)).getOrDefault(studentId, 0);
        return new DailyGoalDto(kind, target, done, done >= target);
    }
}
