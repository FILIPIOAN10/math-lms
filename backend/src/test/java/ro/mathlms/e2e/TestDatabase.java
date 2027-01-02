package ro.mathlms.e2e;

import org.junit.jupiter.api.Assumptions;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;

/**
 * The database of the stack under test, for the little no page and no endpoint can make: a paper handed in weeks ago, a
 * lesson's drawings (they come from an import script). Only when asked for: {@code -De2e.dbUrl} and the password in the
 * {@code E2E_DB_PASSWORD} environment variable (docs/testing/e2e.md), so no run writes to a database by accident.
 */
final class TestDatabase {

    private static final String URL = System.getProperty("e2e.dbUrl", "");

    private TestDatabase() {
    }

    /** Skips the test when no database was given; one that was given and does not answer fails it. */
    static void assumeGiven() {
        Assumptions.assumeFalse(URL.isBlank(), "Fără -De2e.dbUrl (docs/testing/e2e.md)");
    }

    /** The paper was handed in {@code days} days earlier than it really was. */
    static void handedInDaysAgo(long attemptId, int days) {
        long changed = run("UPDATE quiz_attempts SET started_at = started_at - make_interval(days => ?), "
                + "submitted_at = submitted_at - make_interval(days => ?) WHERE id = ? RETURNING id", days, days, attemptId);
        if (changed != attemptId) {
            throw new IllegalStateException("No attempt " + attemptId);
        }
    }

    /** One drawing of a photographed page, not decided on yet, as the import leaves it. Returns its id. */
    static long addDrawing(long photoId, int number, String description, byte[] png) {
        return run("INSERT INTO en_photo_drawings (photo_id, number, description, png) VALUES (?, ?, ?, ?) RETURNING id",
                photoId, number, description, png);
    }

    /** The written-out text of a photographed page. */
    static void writePage(long photoId, String markdown) {
        run("INSERT INTO en_photo_lessons (photo_id, markdown) VALUES (?, ?) RETURNING photo_id", photoId, markdown);
    }

    /** One passage of a lesson page, as the import of the chapter's photos leaves it, standing at {@code vector}. */
    static void addPassage(long chapterId, int page, String content, String vector) {
        run("INSERT INTO tutor_chunks (chapter_id, kind, position, content, content_hash, embedded_with, embedding, book_page) "
                + "VALUES (?, 'THEORY', 1, ?, ?, 'e2e', ?::vector, ?) RETURNING id", chapterId, content, "e".repeat(64), vector, page);
    }

    /** What the tutor writes at night for „Dă-mi una asemănătoare”: where a question stands among the others. */
    static void indexQuestion(long itemId, String vector) {
        run("INSERT INTO similar_index (item_id, content_hash, embedded_with, embedding) VALUES (?, ?, 'e2e', ?::vector) "
                + "RETURNING id", itemId, "e".repeat(64), vector);
    }

    /** The same for a worked example of a lesson. */
    static void indexExample(long exampleId, String vector) {
        run("INSERT INTO similar_index (example_id, content_hash, embedded_with, embedding) VALUES (?, ?, 'e2e', ?::vector) "
                + "RETURNING id", exampleId, "e".repeat(64), vector);
    }

    /** Runs a statement that returns one id. */
    private static long run(String sql, Object... values) {
        try (Connection connection = DriverManager.getConnection(URL, "mathlms", System.getenv("E2E_DB_PASSWORD"));
             PreparedStatement statement = connection.prepareStatement(sql)) {
            for (int i = 0; i < values.length; i++) {
                statement.setObject(i + 1, values[i]);
            }
            try (ResultSet row = statement.executeQuery()) {
                return row.next() ? row.getLong(1) : -1;
            }
        } catch (SQLException e) {
            throw new IllegalStateException("The test database: " + e.getMessage(), e);
        }
    }
}
