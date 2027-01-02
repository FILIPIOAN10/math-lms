package ro.mathlms.tutor;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.io.ClassPathResource;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;

/**
 * The lesson tools ({@code tutor/}, run by hand from another computer, docs/DEPLOY.md section 10) sign in to the
 * database with an account of their own, which reaches the lessons and nothing about people
 * ({@code db/tutor-account.sql}): the owner's password never leaves the server.
 *
 * <p>Made here, after Flyway, at every start: the rights follow the release, a new {@code TUTOR_DB_PASSWORD} takes effect
 * with a restart, and a database restored on a new server gets the account back (backups carry no rights). Without a
 * password (the default) nothing happens. A failure leaves those tools without a database, not the site down.
 */
@Component
public class TutorDatabaseAccount implements ApplicationRunner {

    static final String ROLE = "mathlms_tutor";

    private static final Logger log = LoggerFactory.getLogger(TutorDatabaseAccount.class);

    private final JdbcTemplate jdbc;
    private final TransactionTemplate transaction;
    private final String password;

    public TutorDatabaseAccount(JdbcTemplate jdbc, TransactionTemplate transaction,
                                @Value("${app.tutor.db-password:}") String password) {
        this.jdbc = jdbc;
        this.transaction = transaction;
        this.password = password;
    }

    @Override
    public void run(ApplicationArguments args) {
        if (password.isBlank()) {
            return;
        }
        try {
            transaction.executeWithoutResult(status -> apply());
            log.info("The tutor's database account {} is ready", ROLE);
        } catch (DataAccessException e) {
            // Only the database's own words: Spring's message repeats the statement, and that one holds the password.
            log.error("The tutor's database account {} could not be set up, the lesson tools will not reach the database: {}",
                    ROLE, e.getMostSpecificCause().getMessage());
        }
    }

    private void apply() {
        boolean exists = Boolean.TRUE.equals(jdbc.queryForObject(
                "select exists(select 1 from pg_roles where rolname = ?)", Boolean.class, ROLE));
        // A role takes no parameters: PostgreSQL itself quotes the name and the password.
        String role = jdbc.queryForObject("select format('%s role %I login nosuperuser nocreatedb nocreaterole"
                        + " noreplication nobypassrls password %L', ?::text, ?::text, ?::text)", String.class,
                exists ? "alter" : "create", ROLE, password);
        jdbc.execute(role);
        jdbc.execute(rights());
    }

    private static String rights() {
        try {
            return new ClassPathResource("db/tutor-account.sql").getContentAsString(StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
