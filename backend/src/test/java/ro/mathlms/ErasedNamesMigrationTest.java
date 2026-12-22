package ro.mathlms;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * V122 cleans what the erasures before it left behind: an erased student's name in the description of their simulation
 * tests (and of a copy of one) and in the progress reports frozen for their parents. Nobody else's is touched.
 */
@Testcontainers
class ErasedNamesMigrationTest {

    @Container
    static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer(TestImages.POSTGRES);

    private static final String NAMED = "Simulare EN generată din bancă pentru ";

    @Test
    void anErasedStudentsNameLeavesTheSimulationsAndTheReportsAndNobodyElsesIsTouched() throws SQLException {
        flyway("121").migrate();
        try (Connection connection = connect(); Statement sql = connection.createStatement()) {
            // 901 erased (was "Radu Simulare"), 902 a live namesake of theirs, 903 erased (was "Ana Gone"), 904 live
            sql.execute("""
                    insert into users (id, email, full_name, role, status, erased) values
                      (901, 'erased-a@erased.invalid', 'Utilizator șters', 'STUDENT', 'ACTIVE', true),
                      (902, 'radu@scoala.ro', 'Radu Simulare', 'STUDENT', 'ACTIVE', false),
                      (903, 'erased-b@erased.invalid', 'Utilizator șters', 'STUDENT', 'ACTIVE', true),
                      (904, 'ion@scoala.ro', 'Ion Live', 'STUDENT', 'ACTIVE', false)""");
            sql.execute("insert into school_classes (id, name) values (901, 'Clasa V122')");
            sql.execute("insert into quizzes (id, title, description, simulation) values"
                    + " (901, 'Simularea 1', '" + NAMED + "Radu Simulare.', true),"   // the erased Radu's
                    + " (902, 'Simularea 1', '" + NAMED + "Radu Simulare.', true),"   // the live Radu's
                    + " (903, 'Copie', '" + NAMED + "Ana Gone.', false),"             // a copy naming nobody who is left
                    + " (904, 'Simularea 2', '" + NAMED + "Ion Live.', true),"
                    + " (905, 'Teză', 'Recapitulare', false)");
            sql.execute("""
                    insert into quiz_attempts (quiz_id, student_id, started_at) values
                      (901, 901, now()), (902, 902, now()), (904, 904, now())""");
            sql.execute("""
                    insert into progress_reports (student_id, school_class_id, period_from, period_to, teacher_comment) values
                      (901, 901, current_date - 30, current_date, 'Radu a lucrat bine.'),
                      (904, 901, current_date - 30, current_date, 'Ion a lucrat bine.')""");
        }

        flyway("latest").migrate();

        assertThat(description(901)).isEqualTo("Simulare EN generată din bancă.");
        assertThat(description(902)).isEqualTo(NAMED + "Radu Simulare.");
        assertThat(description(903)).isEqualTo("Simulare EN generată din bancă.");
        assertThat(description(904)).isEqualTo(NAMED + "Ion Live.");
        assertThat(description(905)).isEqualTo("Recapitulare");
        assertThat(one("select string_agg(student_id::text, ',' order by student_id) from progress_reports")).isEqualTo("904");
    }

    private static String description(long quizId) throws SQLException {
        return one("select description from quizzes where id = " + quizId);
    }

    private static String one(String query) throws SQLException {
        try (Connection connection = connect(); Statement sql = connection.createStatement();
             ResultSet found = sql.executeQuery(query)) {
            found.next();
            return found.getString(1);
        }
    }

    private static Flyway flyway(String target) {
        return Flyway.configure().dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .locations("classpath:db/migration").target(target).load();
    }

    private static Connection connect() throws SQLException {
        return DriverManager.getConnection(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
    }
}
