package ro.mathlms;

import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.testcontainers.containers.Container.ExecResult;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.MountableFile;

import java.nio.file.Path;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The scripts that empty a developer's database (deploy/dev-*.sql) still run on today's schema, over the data of
 * {@link FilledDatabaseMigrationTest}. A new table that points at tests or classes with no ON DELETE rule stops them: it
 * is then deleted by name in the scripts, before the table it points at.
 */
@Testcontainers
class DevResetScriptsTest {

    @Container
    static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer(TestImages.POSTGRES);

    private static Map<String, Long> before;

    @BeforeAll
    static void fill() throws Exception {
        FilledDatabaseMigrationTest.fill(POSTGRES);
        FilledDatabaseMigrationTest.flyway(POSTGRES, "latest").migrate();
        before = FilledDatabaseMigrationTest.rows(POSTGRES.getJdbcUrl());
        assertThat(before.get("quiz_attempts")).isPositive();
    }

    @Test
    void theFullResetLeavesTheSixSeedAccountsAndTheLessons() throws Exception {
        Map<String, Long> after = run("dev-reset.sql", "");

        assertNoTests(after);
        assertThat(after).containsEntry("users", 6L).containsEntry("school_classes", 0L).containsEntry("books", 0L)
                .containsEntry("conversations", 0L).containsEntry("schools", 0L);
        assertKept(after, "en_chapters", "en_chapter_examples");
    }

    @Test
    void clearingTheContentKeepsEveryAccount() throws Exception {
        Map<String, Long> after = run("dev-clear-content.sql", "");

        assertNoTests(after);
        assertThat(after).containsEntry("school_classes", 0L).containsEntry("books", 0L).containsEntry("conversations", 0L);
        assertKept(after, "users", "totp_recovery_codes", "en_chapters", "en_chapter_examples");
    }

    @Test
    void clearingTheTestsKeepsTheClassesUnlessAsked() throws Exception {
        Map<String, Long> after = run("dev-clear-tests.sql", "");
        assertNoTests(after);
        assertKept(after, "users", "school_classes", "enrollments", "books", "exercises", "invite_links", "messages", "en_chapters");

        Map<String, Long> withClasses = run("dev-clear-tests.sql", "-v clase=1");
        assertNoTests(withClasses);
        assertThat(withClasses).containsEntry("school_classes", 0L).containsEntry("enrollments", 0L).containsEntry("books", 0L);
        assertKept(withClasses, "users", "messages", "en_chapters");
    }

    private static void assertNoTests(Map<String, Long> after) {
        assertThat(after).containsEntry("quizzes", 0L).containsEntry("quiz_items", 0L).containsEntry("quiz_attempts", 0L)
                .containsEntry("assignments", 0L).containsEntry("live_sessions", 0L).containsEntry("notifications", 0L);
    }

    private static void assertKept(Map<String, Long> after, String... tables) {
        for (String table : tables) {
            assertThat(after.get(table)).as(table).isPositive().isEqualTo(before.get(table));
        }
    }

    /** Runs the script as the docs say (psql, from its input) on a copy of the filled database; the rows left in it. */
    private static Map<String, Long> run(String script, String options) throws Exception {
        POSTGRES.copyFileToContainer(MountableFile.forHostPath(Path.of("..", "deploy", script)), "/tmp/" + script);
        String user = " -U " + POSTGRES.getUsername() + " ";
        ExecResult result = POSTGRES.execInContainer("bash", "-c", "dropdb --if-exists" + user + "copy"
                + " && createdb" + user + "-T " + POSTGRES.getDatabaseName() + " copy"
                + " && psql" + user + "-d copy " + options + " < /tmp/" + script);
        assertThat(result.getExitCode()).as(script + ": " + result.getStderr()).isZero();
        return FilledDatabaseMigrationTest.rows(
                POSTGRES.getJdbcUrl().replace("/" + POSTGRES.getDatabaseName(), "/copy"));
    }
}
