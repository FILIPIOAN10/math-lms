package ro.mathlms.gamification;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Date;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;

/**
 * „Calcul rapid" (V145): the student's record per level, for them alone (no leaderboard). The minute is played in the
 * browser, so the number is what the browser counted.
 */
@Service
public class MentalMathRecords {

    /** An answer a second is more than anyone gives. */
    public static final int MAX_CORRECT = 60;

    private static final ZoneId ZONE = ZoneId.of("Europe/Bucharest");

    /** The kinds of sums; frontend lib/mentalMath.ts makes them. */
    public enum Level {
        ADDITION, MULTIPLICATION, FRACTIONS, PERCENTS, POWERS
    }

    /** {@code playedOn}: the day of the record. */
    public record RecordDto(Level level, int best, LocalDate playedOn) {
    }

    private final JdbcTemplate jdbc;
    private final Clock clock;

    public MentalMathRecords(JdbcTemplate jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    /** The levels played so far. */
    public List<RecordDto> of(Long studentId) {
        return jdbc.query("SELECT level, best, played_on FROM mental_math_best WHERE student_id = ? ORDER BY level",
                (rs, n) -> new RecordDto(Level.valueOf(rs.getString("level")), rs.getInt("best"),
                        rs.getObject("played_on", LocalDate.class)), studentId);
    }

    /** A minute played: the record stays unless this is a better one. */
    @Transactional
    public List<RecordDto> played(Long studentId, Level level, int correct) {
        jdbc.update("""
                INSERT INTO mental_math_best (student_id, level, best, played_on) VALUES (?, ?, ?, ?)
                ON CONFLICT (student_id, level) DO UPDATE SET best = EXCLUDED.best, played_on = EXCLUDED.played_on
                 WHERE EXCLUDED.best > mental_math_best.best""",
                studentId, level.name(), correct, Date.valueOf(LocalDate.now(clock.withZone(ZONE))));
        return of(studentId);
    }
}
