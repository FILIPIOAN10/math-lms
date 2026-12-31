package ro.mathlms.quiz;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * „Întrebarea asta e greșită" ({@code item_flags}, V141): what students who handed a test in say is wrong with one of its
 * questions, until the teacher closes it. One row per (question, student), so flagging twice counts once. Plain JDBC,
 * like {@link ExplanationRequests}.
 */
@Component
public class ItemFlags {

    public static final int MAX_NOTE = 300;

    public enum Reason { WRONG_KEY, UNCLEAR, TYPO, FIGURE }

    public record ReasonCountDto(Reason reason, int students) {
    }

    /** A question with flags: how many students, for which reasons (the most named first), their notes, since when. */
    public record FlaggedItemDto(Long itemId, Long quizId, String quizTitle, String statement, QuizItemType type,
                                 int students, List<ReasonCountDto> reasons, List<String> notes, Instant oldest) {
    }

    /** One of a student's flags, for their data export. */
    public record OwnFlag(String statement, Reason reason, String note, Instant createdAt) {
    }

    private record Row(Long itemId, Long quizId, String quizTitle, String statement, QuizItemType type, Reason reason,
                       String note, Instant createdAt) {
    }

    private final JdbcTemplate jdbc;

    public ItemFlags(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** Whether the student handed in a paper with this question; a paper still being written does not count. */
    boolean mayFlag(Long itemId, Long studentId) {
        return Boolean.TRUE.equals(jdbc.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM quiz_items i JOIN quiz_attempts a ON a.quiz_id = i.quiz_id
                               WHERE i.id = ? AND i.deleted_at IS NULL AND a.student_id = ? AND a.status <> 'IN_PROGRESS')""",
                Boolean.class, itemId, studentId));
    }

    /** Notes the flag; false when this student had already flagged the question (the first one stays). */
    boolean add(Long itemId, Long studentId, Reason reason, String note, Instant at) {
        return jdbc.update("INSERT INTO item_flags (item_id, student_id, reason, note, created_at) VALUES (?, ?, ?, ?, ?)"
                + " ON CONFLICT (item_id, student_id) DO NOTHING", itemId, studentId, reason.name(), note, Timestamp.from(at)) > 0;
    }

    /** The questions of one test this student flagged and still wait. */
    Set<Long> flaggedBy(Long studentId, Long quizId) {
        return new HashSet<>(jdbc.queryForList("SELECT f.item_id FROM item_flags f JOIN quiz_items i ON i.id = f.item_id"
                + " WHERE f.student_id = ? AND i.quiz_id = ?", Long.class, studentId, quizId));
    }

    /** The flagged questions, the one named by most students first; {@code teacherId} null = every test (an ADMIN). */
    public List<FlaggedItemDto> pending(Long teacherId) {
        Map<Long, List<Row>> byItem = new LinkedHashMap<>();
        jdbc.query("""
                        SELECT i.id, q.id AS quiz_id, q.title, i.statement, i.type, f.reason, f.note, f.created_at
                        FROM item_flags f JOIN quiz_items i ON i.id = f.item_id AND i.deleted_at IS NULL
                        JOIN quizzes q ON q.id = i.quiz_id
                        WHERE (?::bigint IS NULL OR q.teacher_id = ?) ORDER BY f.created_at, f.student_id""",
                rs -> {
                    Row row = new Row(rs.getLong("id"), rs.getLong("quiz_id"), rs.getString("title"),
                            rs.getString("statement"), QuizItemType.valueOf(rs.getString("type")),
                            Reason.valueOf(rs.getString("reason")), rs.getString("note"),
                            rs.getTimestamp("created_at").toInstant());
                    byItem.computeIfAbsent(row.itemId(), id -> new ArrayList<>()).add(row);
                }, teacherId, teacherId);
        return byItem.values().stream().map(ItemFlags::together)
                .sorted(Comparator.comparingInt(FlaggedItemDto::students).reversed().thenComparing(FlaggedItemDto::oldest))
                .toList();
    }

    private static FlaggedItemDto together(List<Row> rows) {
        Map<Reason, Integer> counts = new LinkedHashMap<>();
        rows.forEach(row -> counts.merge(row.reason(), 1, Integer::sum));
        List<ReasonCountDto> reasons = counts.entrySet().stream().map(e -> new ReasonCountDto(e.getKey(), e.getValue()))
                .sorted(Comparator.comparingInt(ReasonCountDto::students).reversed()).toList();
        Row first = rows.getFirst();
        return new FlaggedItemDto(first.itemId(), first.quizId(), first.quizTitle(), first.statement(), first.type(),
                rows.size(), reasons, rows.stream().map(Row::note).filter(n -> n != null).toList(), first.createdAt());
    }

    /** The teacher looked at it: its flags are done with. */
    public void dismiss(Long itemId) {
        jdbc.update("DELETE FROM item_flags WHERE item_id = ?", itemId);
    }

    /** GDPR erasure. */
    public void deleteForStudent(Long studentId) {
        jdbc.update("DELETE FROM item_flags WHERE student_id = ?", studentId);
    }

    /** GDPR export: what the student flagged and still waits, newest first. */
    public List<OwnFlag> ofStudent(Long studentId) {
        return jdbc.query("""
                        SELECT i.statement, f.reason, f.note, f.created_at FROM item_flags f
                        JOIN quiz_items i ON i.id = f.item_id WHERE f.student_id = ? ORDER BY f.created_at DESC""",
                (rs, n) -> new OwnFlag(rs.getString("statement"), Reason.valueOf(rs.getString("reason")),
                        rs.getString("note"), rs.getTimestamp("created_at").toInstant()),
                studentId);
    }
}
