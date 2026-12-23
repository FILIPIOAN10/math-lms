package ro.mathlms.dailyproblem;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.dailyproblem.DailyProblemPool.Candidate;
import ro.mathlms.mistakes.MistakeDtos.SelfGrade;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

/** The problems given to each student, one a day, and how each went ({@code daily_problems}, V123). */
@Component
public class DailyProblemLog {

    /**
     * One problem given: a question of a test ({@code itemId}) or an exercise of the collection ({@code exerciseId}), with
     * its words as they are now. {@code result} null = the student has not finished it yet.
     */
    public record Given(Long id, Long studentId, Long itemId, Long exerciseId, Long chapterId, boolean again,
                        Instant givenAt, SelfGrade result, Instant answeredAt, String statement) {
    }

    private static final String SELECT = """
            SELECT d.id, d.student_id, d.item_id, d.exercise_id, d.chapter_id, d.again, d.given_at, d.result, d.answered_at,
                   coalesce(i.statement, e.statement) AS statement
              FROM daily_problems d
              LEFT JOIN quiz_items i ON i.id = d.item_id
              LEFT JOIN recap_exercises e ON e.id = d.exercise_id
            """;

    private final NamedParameterJdbcTemplate jdbc;

    public DailyProblemLog(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** Every problem the student was given, oldest first: at most one a day. */
    @Transactional(readOnly = true)
    public List<Given> of(long studentId) {
        return jdbc.query(SELECT + " WHERE d.student_id = :student ORDER BY d.id",
                new MapSqlParameterSource("student", studentId), DailyProblemLog::given);
    }

    Optional<Given> find(long id) {
        return jdbc.query(SELECT + " WHERE d.id = :id", new MapSqlParameterSource("id", id), DailyProblemLog::given)
                .stream().findFirst();
    }

    /** The problem the student has not finished yet; at most one (a unique index holds it). */
    Optional<Given> open(long studentId) {
        return jdbc.query(SELECT + " WHERE d.student_id = :student AND d.result IS NULL",
                new MapSqlParameterSource("student", studentId), DailyProblemLog::given).stream().findFirst();
    }

    /** Gives the problem; nothing happens when the student has an open one already (the page opened in two tabs). */
    void give(long studentId, Candidate problem, Instant at) {
        jdbc.update("""
                INSERT INTO daily_problems (student_id, item_id, exercise_id, chapter_id, again, given_at)
                VALUES (:student, :item, :exercise, :chapter, :again, :at)
                ON CONFLICT (student_id) WHERE result IS NULL DO NOTHING""",
                new MapSqlParameterSource("student", studentId).addValue("item", problem.itemId())
                        .addValue("exercise", problem.exerciseId()).addValue("chapter", problem.chapterId())
                        .addValue("again", problem.again()).addValue("at", Timestamp.from(at)));
    }

    void finish(long id, SelfGrade result, Instant at) {
        jdbc.update("UPDATE daily_problems SET result = :result, answered_at = :at WHERE id = :id",
                new MapSqlParameterSource("id", id).addValue("result", result.name()).addValue("at", Timestamp.from(at)));
    }

    /** An open problem the student may not have any more: as if it had not been given. */
    void takeBack(long id) {
        jdbc.update("DELETE FROM daily_problems WHERE id = :id AND result IS NULL", new MapSqlParameterSource("id", id));
    }

    /** Erasure: the account row stays as a tombstone, so nothing cascades. */
    @Transactional
    public void eraseStudent(long studentId) {
        jdbc.update("DELETE FROM daily_problems WHERE student_id = :student",
                new MapSqlParameterSource("student", studentId));
    }

    private static Given given(ResultSet rs, int row) throws SQLException {
        String result = rs.getString("result");
        Timestamp answeredAt = rs.getTimestamp("answered_at");
        return new Given(rs.getLong("id"), rs.getLong("student_id"), rs.getObject("item_id", Long.class),
                rs.getObject("exercise_id", Long.class), rs.getLong("chapter_id"), rs.getBoolean("again"),
                rs.getTimestamp("given_at").toInstant(), result == null ? null : SelfGrade.valueOf(result),
                answeredAt == null ? null : answeredAt.toInstant(), rs.getString("statement"));
    }
}
