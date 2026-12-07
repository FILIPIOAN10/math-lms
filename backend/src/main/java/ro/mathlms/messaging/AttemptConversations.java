package ro.mathlms.messaging;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.sql.Timestamp;
import java.util.Collection;
import java.util.List;

/**
 * Keeps the messages about a paper that is being deleted. A question asked on one item of an attempt is its own
 * conversation; deleting the attempt would turn it into a general conversation between the same people (attempt and item
 * set to null), which clashes with the one general conversation they may already have (uk_conversation_general). So
 * before the attempts go, each such conversation is folded into that general conversation - its messages moved, the
 * empty shell deleted - or, where there is none yet, becomes it.
 */
@Component
public class AttemptConversations {

    private final JdbcTemplate jdbc;

    AttemptConversations(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    private record Row(long id, long teacherId, long otherId, Long studentId, Timestamp lastMessageAt) {
    }

    /** Call inside the deleting transaction, before the attempts are deleted. */
    public void keepWithoutAttempts(Collection<Long> attemptIds) {
        if (attemptIds.isEmpty()) {
            return;
        }
        List<Row> rows = jdbc.query(
                "SELECT id, teacher_id, other_id, student_id, last_message_at FROM conversations "
                        + "WHERE attempt_id = ANY (?) ORDER BY id",
                (rs, i) -> new Row(rs.getLong("id"), rs.getLong("teacher_id"), rs.getLong("other_id"),
                        (Long) rs.getObject("student_id"), rs.getTimestamp("last_message_at")),
                (Object) attemptIds.toArray(Long[]::new));
        for (Row row : rows) {
            List<Long> general = jdbc.queryForList(
                    "SELECT id FROM conversations WHERE teacher_id = ? AND other_id = ? "
                            + "AND COALESCE(student_id, 0) = COALESCE(?, 0) AND attempt_id IS NULL",
                    Long.class, row.teacherId(), row.otherId(), row.studentId());
            if (general.isEmpty()) {
                jdbc.update("UPDATE conversations SET attempt_id = NULL, item_id = NULL WHERE id = ?", row.id());
                continue;
            }
            long into = general.getFirst();
            jdbc.update("UPDATE messages SET conversation_id = ? WHERE conversation_id = ?", into, row.id());
            jdbc.update("UPDATE conversations SET last_message_at = GREATEST(last_message_at, ?) WHERE id = ?",
                    row.lastMessageAt(), into);
            jdbc.update("DELETE FROM conversations WHERE id = ?", row.id());
        }
    }
}
