package ro.mathlms.digest;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;
import ro.mathlms.assignment.AssignmentProgress;
import ro.mathlms.assignment.AssignmentService;
import ro.mathlms.gamification.ActivityCounter;
import ro.mathlms.gamification.BadgeCode;
import ro.mathlms.review.ReviewService;
import ro.mathlms.user.User;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;

/**
 * Builds one student's week from what is stored: answers ({@link ActivityCounter}), the tests handed in and graded that
 * week, the badges earned, the homework whose deadline fell in the week and was not handed in, and the review streak.
 * Reads only; the caller keeps the result.
 */
@Component
public class WeeklyDigestBuilder {

    public static final ZoneId ZONE = ZoneId.of("Europe/Bucharest");

    private final NamedParameterJdbcTemplate jdbc;
    private final ActivityCounter activity;
    private final AssignmentService assignments;
    private final ReviewService reviews;

    public WeeklyDigestBuilder(NamedParameterJdbcTemplate jdbc, ActivityCounter activity, AssignmentService assignments,
                               ReviewService reviews) {
        this.jdbc = jdbc;
        this.activity = activity;
        this.assignments = assignments;
        this.reviews = reviews;
    }

    public WeeklyDigestDto build(User student, LocalDate weekStart) {
        Instant from = weekStart.atStartOfDay(ZONE).toInstant();
        Instant to = weekStart.plusDays(7).atStartOfDay(ZONE).toInstant();
        List<Long> id = List.of(student.getId());
        int questions = activity.questions(id, from, to).getOrDefault(student.getId(), 0);
        int minutes = activity.minutes(id, from, to).getOrDefault(student.getId(), 0);
        MapSqlParameterSource p = new MapSqlParameterSource("s", student.getId())
                .addValue("from", Timestamp.from(from)).addValue("to", Timestamp.from(to));

        Integer activeDays = jdbc.queryForObject("""
                SELECT count(DISTINCT d) FROM (
                    SELECT (answered_at AT TIME ZONE 'Europe/Bucharest')::date AS d FROM review_answers
                     WHERE student_id = :s AND answered_at >= :from AND answered_at < :to
                    UNION
                    SELECT (submitted_at AT TIME ZONE 'Europe/Bucharest')::date FROM quiz_attempts
                     WHERE student_id = :s AND submitted_at >= :from AND submitted_at < :to
                    UNION
                    SELECT (answered_at AT TIME ZONE 'Europe/Bucharest')::date FROM daily_problems
                     WHERE student_id = :s AND answered_at >= :from AND answered_at < :to
                ) days
                """, p, Integer.class);
        Integer handedIn = jdbc.queryForObject("""
                SELECT count(*) FROM quiz_attempts WHERE student_id = :s AND mode = 'TEST'
                   AND status IN ('SUBMITTED', 'GRADED') AND submitted_at >= :from AND submitted_at < :to
                """, p, Integer.class);
        List<WeeklyDigestDto.Grade> grades = jdbc.query("""
                SELECT q.title, a.score,
                       (SELECT coalesce(sum(i.points), 0) FROM quiz_items i WHERE i.quiz_id = q.id AND i.deleted_at IS NULL) AS max_score
                  FROM quiz_attempts a JOIN quizzes q ON q.id = a.quiz_id
                 WHERE a.student_id = :s AND a.mode = 'TEST' AND a.status = 'GRADED'
                   AND a.submitted_at >= :from AND a.submitted_at < :to
                 ORDER BY a.submitted_at
                """, p, (rs, n) -> new WeeklyDigestDto.Grade(rs.getString("title"), rs.getInt("score"),
                rs.getInt("max_score")));
        List<String> badges = jdbc.query("""
                SELECT code, detail FROM student_badges WHERE student_id = :s AND earned_at >= :from AND earned_at < :to
                 ORDER BY earned_at
                """, p, (rs, n) -> {
            String title = BadgeCode.valueOf(rs.getString("code")).title();
            String detail = rs.getString("detail");
            return detail == null ? title : title + " (" + detail + ")";
        });
        int missed = (int) assignments.myAssignments(student.getEmail()).stream()
                .filter(a -> !a.excused() && a.dueAt() != null && !a.dueAt().isBefore(from) && a.dueAt().isBefore(to))
                .filter(a -> a.late() // handed in after its deadline: still missed that week
                        || a.state() == AssignmentProgress.State.NOT_STARTED
                        || a.state() == AssignmentProgress.State.IN_PROGRESS)
                .count();
        int streak = reviews.status(student.getId()).streak();
        int days = activeDays == null ? 0 : activeDays;
        int tests = handedIn == null ? 0 : handedIn;
        return new WeeklyDigestDto(weekStart, weekStart.plusDays(6), student.getFullName(), questions, minutes, days,
                tests, grades, badges, missed, streak, questions == 0 && tests == 0);
    }
}
