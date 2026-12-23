package ro.mathlms.gamification;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.Collection;
import java.util.HashMap;
import java.util.Map;

/**
 * How much students worked between two moments, read from what is already stored: the review answers (each has its
 * time) and the answers of the tests handed in (an answer has no time of its own: it counts when its test was handed
 * in). Minutes are an estimate - a handed-in test's time from start to hand-in (at most two hours), plus one minute per
 * review answer. A test handed in counts at least one minute (a quick one would otherwise read "1 test, 0 minutes").
 * A finished „Problema zilei” is one question and ten minutes: it is solved on paper.
 */
@Component
public class ActivityCounter {

    /** A test left open all night is not two days of work. */
    static final int MAX_TEST_MINUTES = 120;
    /** What a problem with a full solution takes, more or less. */
    static final int PROBLEM_MINUTES = 10;

    private final NamedParameterJdbcTemplate jdbc;

    public ActivityCounter(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** Questions answered by each student in [from, to); a student with none is missing from the map. */
    public Map<Long, Integer> questions(Collection<Long> studentIds, Instant from, Instant to) {
        if (studentIds.isEmpty()) {
            return Map.of();
        }
        Map<Long, Integer> counts = new HashMap<>();
        jdbc.query("""
                SELECT student_id, count(*) AS n FROM (
                    SELECT ra.student_id FROM review_answers ra
                     WHERE ra.student_id IN (:ids) AND ra.answered_at >= :from AND ra.answered_at < :to
                    UNION ALL
                    SELECT qa.student_id FROM item_responses ir JOIN quiz_attempts qa ON qa.id = ir.attempt_id
                     WHERE qa.student_id IN (:ids) AND qa.submitted_at >= :from AND qa.submitted_at < :to
                    UNION ALL
                    SELECT dp.student_id FROM daily_problems dp
                     WHERE dp.student_id IN (:ids) AND dp.answered_at >= :from AND dp.answered_at < :to
                ) answers GROUP BY student_id
                """, params(studentIds, from, to),
                rs -> {
                    counts.put(rs.getLong("student_id"), rs.getInt("n"));
                });
        return counts;
    }

    /** Estimated minutes of work of each student in [from, to). */
    public Map<Long, Integer> minutes(Collection<Long> studentIds, Instant from, Instant to) {
        if (studentIds.isEmpty()) {
            return Map.of();
        }
        Map<Long, Integer> minutes = new HashMap<>();
        jdbc.query("""
                SELECT student_id, round(sum(m)) AS n FROM (
                    SELECT ra.student_id, 1.0 AS m FROM review_answers ra
                     WHERE ra.student_id IN (:ids) AND ra.answered_at >= :from AND ra.answered_at < :to
                    UNION ALL
                    SELECT qa.student_id, greatest(least(extract(epoch FROM qa.submitted_at - qa.started_at) / 60.0, :cap), 1) AS m
                      FROM quiz_attempts qa
                     WHERE qa.student_id IN (:ids) AND qa.submitted_at >= :from AND qa.submitted_at < :to
                    UNION ALL
                    SELECT dp.student_id, :problem AS m FROM daily_problems dp
                     WHERE dp.student_id IN (:ids) AND dp.answered_at >= :from AND dp.answered_at < :to
                ) work GROUP BY student_id
                """, params(studentIds, from, to).addValue("cap", MAX_TEST_MINUTES).addValue("problem", PROBLEM_MINUTES),
                rs -> {
                    minutes.put(rs.getLong("student_id"), rs.getInt("n"));
                });
        return minutes;
    }

    private static MapSqlParameterSource params(Collection<Long> ids, Instant from, Instant to) {
        return new MapSqlParameterSource("ids", ids)
                .addValue("from", Timestamp.from(from))
                .addValue("to", Timestamp.from(to));
    }
}
