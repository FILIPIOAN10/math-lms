package ro.mathlms;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.testcontainers.containers.Container.ExecResult;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.MountableFile;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * New migrations run over a database with data in it, as they will on the server. Every other test migrates an empty
 * one, where a NOT NULL column without a default, a unique index over duplicates or a stricter check always passes.
 * The data is what a full E2E run leaves behind (test accounts only), taken at the version in the file's name; the
 * migrations after it are the ones tried. How to take a newer one: docs/testing/automated.md.
 */
@Testcontainers
class FilledDatabaseMigrationTest {

    private static final Path FOLDER = Path.of("src/test/resources/migration");
    private static final Pattern NAME = Pattern.compile("filled-v(\\d+)\\.sql\\.gz");

    /** Tables a migration after the data's version is meant to drop or empty, with the reason. */
    private static final Map<String, String> MEANT_TO_LOSE_ROWS = Map.of();

    /** Fewer tables than this with rows in them: the file is not from a full run. */
    private static final long FILLED = 50;

    @Container
    static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer(TestImages.POSTGRES);

    @Test
    void theNewMigrationsRunOverRealShapedDataAndLoseNone() throws Exception {
        fill(POSTGRES);
        Map<String, Long> before = rows(POSTGRES.getJdbcUrl());
        assertThat(before.values().stream().filter(n -> n > 0).count()).as("tables with data").isGreaterThan(FILLED);

        flyway(POSTGRES, "latest").migrate(); // a migration the data does not fit fails here, with the row it stopped at

        Map<String, Long> after = rows(POSTGRES.getJdbcUrl());
        List<String> lost = new ArrayList<>();
        before.forEach((table, count) -> {
            Long now = after.get(table);
            if ((now == null || now < count) && !MEANT_TO_LOSE_ROWS.containsKey(table)) {
                lost.add(table + ": " + count + " rows before, " + (now == null ? "no table" : now) + " after");
            }
        });
        assertThat(lost).as("rows lost by a migration; if that is meant, say so in MEANT_TO_LOSE_ROWS").isEmpty();
    }

    /** The schema at the data's version, with the data in it. */
    static void fill(PostgreSQLContainer postgres) throws Exception {
        Path data;
        try (var files = Files.list(FOLDER)) {
            data = files.filter(f -> NAME.matcher(f.getFileName().toString()).matches()).findFirst().orElseThrow();
        }
        Matcher version = NAME.matcher(data.getFileName().toString());
        assertThat(version.matches()).isTrue();
        flyway(postgres, version.group(1)).migrate();
        load(postgres, data);
    }

    static Flyway flyway(PostgreSQLContainer postgres, String target) {
        return Flyway.configure().dataSource(postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword())
                .locations("classpath:db/migration").target(target).load();
    }

    /** In place of the rows the migrations themselves put in: the file has those too, as the app left them. */
    private static void load(PostgreSQLContainer postgres, Path data) throws SQLException, IOException, InterruptedException {
        try (Connection connection = connect(postgres.getJdbcUrl()); Statement statement = connection.createStatement()) {
            statement.execute("truncate " + String.join(", ", rows(postgres.getJdbcUrl()).keySet()) + " restart identity cascade");
        }
        postgres.copyFileToContainer(MountableFile.forHostPath(data), "/tmp/data.sql.gz");
        // replica: the tables come in any order, so the foreign keys are not checked row by row
        ExecResult loaded = postgres.execInContainer("bash", "-c", "set -o pipefail; (echo 'set session_replication_role = replica;'; "
                + "gunzip -c /tmp/data.sql.gz) | psql -q -v ON_ERROR_STOP=1 -U " + postgres.getUsername()
                + " -d " + postgres.getDatabaseName());
        assertThat(loaded.getExitCode()).as(loaded.getStderr()).isZero();
    }

    static Map<String, Long> rows(String jdbcUrl) throws SQLException {
        Map<String, Long> rows = new TreeMap<>();
        try (Connection connection = connect(jdbcUrl); Statement statement = connection.createStatement()) {
            List<String> tables = new ArrayList<>();
            try (ResultSet found = statement.executeQuery("select tablename from pg_tables where schemaname = 'public'"
                    + " and tablename <> 'flyway_schema_history'")) {
                while (found.next()) {
                    tables.add(found.getString(1));
                }
            }
            for (String table : tables) {
                try (ResultSet count = statement.executeQuery("select count(*) from " + table)) {
                    count.next();
                    rows.put(table, count.getLong(1));
                }
            }
        }
        return rows;
    }

    private static Connection connect(String jdbcUrl) throws SQLException {
        return DriverManager.getConnection(jdbcUrl, POSTGRES.getUsername(), POSTGRES.getPassword());
    }
}
