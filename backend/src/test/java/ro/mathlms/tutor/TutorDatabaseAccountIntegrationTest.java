package ro.mathlms.tutor;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.postgresql.PostgreSQLContainer;
import ro.mathlms.TestcontainersConfiguration;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** The tutor's own database account: it signs in, reaches the lessons, and nothing about people. */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
@ExtendWith(OutputCaptureExtension.class)
class TutorDatabaseAccountIntegrationTest {

    @Autowired private JdbcTemplate jdbc;
    @Autowired private TransactionTemplate transaction;
    @Autowired private PostgreSQLContainer postgres;

    @AfterEach
    void takeTheAccountAway() {
        if (exists()) {
            jdbc.execute("drop owned by mathlms_tutor");
            jdbc.execute("drop role mathlms_tutor");
        }
    }

    private void start(String password) {
        new TutorDatabaseAccount(jdbc, transaction, password).run(null);
    }

    private boolean exists() {
        return Boolean.TRUE.equals(jdbc.queryForObject(
                "select exists(select 1 from pg_roles where rolname = 'mathlms_tutor')", Boolean.class));
    }

    private void asTutor(String password, String sql) throws SQLException {
        try (Connection connection = DriverManager.getConnection(postgres.getJdbcUrl(), "mathlms_tutor", password);
             var statement = connection.createStatement()) {
            statement.execute(sql);
        }
    }

    @Test
    void theTutorReachesTheLessonsAndNothingAboutPeople() throws SQLException {
        start("parola-1");

        asTutor("parola-1", "select notes from en_chapters");
        asTutor("parola-1", "select id, statement from quiz_items");
        for (String refused : new String[]{"select email from users", "select body from messages",
                "select score from quiz_attempts", "select title from notifications", "select * from quiz_items",
                "select feature from ai_usage", "update en_chapters set title = 'x'", "delete from en_chapters",
                "update users set role = 'ADMIN'", "create table public.mine (id int)",
                "alter role mathlms_tutor superuser"}) {
            assertThatThrownBy(() -> asTutor("parola-1", refused)).as(refused)
                    .isInstanceOfSatisfying(SQLException.class, e -> assertThat(e.getSQLState()).isEqualTo("42501"));
        }
    }

    /** The whole list, so a table reaches the tutor only when somebody means it to. */
    @Test
    void itHasRightsOnTheseTablesOnly() {
        start("parola-1");

        assertThat(jdbc.queryForList("""
                select c.relname from pg_class c
                 where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'p')
                   and has_any_column_privilege('mathlms_tutor', c.oid, 'select, insert, update, references')
                 order by 1""", String.class))
                .containsExactly("ai_usage", "en_chapter_examples", "en_chapter_lessons", "en_chapter_photos",
                        "en_chapter_slots", "en_chapters", "en_photo_drawings", "en_photo_lessons", "quiz_items",
                        "similar_index", "tutor_chunks", "tutor_photo_transcripts");
    }

    @Test
    void anotherStartChangesThePasswordAndTakesBackWhatIsNoLongerInTheFile() throws SQLException {
        start("parola-1");
        jdbc.execute("grant select on users to mathlms_tutor");
        jdbc.execute("alter role mathlms_tutor createdb");

        start("alta'parola \\ $1 %s"); // quoted by PostgreSQL, whatever is in it

        asTutor("alta'parola \\ $1 %s", "select 1 from en_chapters");
        assertThatThrownBy(() -> asTutor("parola-1", "select 1")).isInstanceOf(SQLException.class);
        assertThatThrownBy(() -> asTutor("alta'parola \\ $1 %s", "select 1 from users")).isInstanceOf(SQLException.class);
        assertThat(jdbc.queryForObject("select rolcreatedb from pg_roles where rolname = 'mathlms_tutor'", Boolean.class))
                .isFalse();
    }

    @Test
    void withoutAPasswordThereIsNoAccount() {
        start("");

        assertThat(exists()).isFalse();
    }

    @Test
    void aFailureIsLoggedWithoutThePasswordAndLeavesTheAppRunning(CapturedOutput output) {
        jdbc.execute("alter table similar_index rename to similar_index_gone");
        try {
            start("parola-secreta");
        } finally {
            jdbc.execute("alter table similar_index_gone rename to similar_index");
        }

        assertThat(output).contains("could not be set up").contains("similar_index").doesNotContain("parola-secreta");
        assertThat(exists()).isFalse(); // all or nothing
    }
}
