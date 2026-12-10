package ro.mathlms.idempotency;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;
import ro.mathlms.TestcontainersConfiguration;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The nightly key purge on real Postgres, with a fixed clock set long before any other test's rows: keys older than
 * the retention go, younger ones stay, and a second run deletes nothing.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class IdempotencyPurgerIntegrationTest {

    private static final Instant NOW = Instant.parse("2001-03-10T03:45:00Z");

    @Autowired private IdempotencyKeyRepository repository;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private TransactionTemplate tx;

    private void key(String key, Instant createdAt) {
        jdbc.update("insert into idempotency_keys (idempotency_key, scope, request_hash, status, created_at)"
                + " values (?, 'purge-it', 'h', 'COMPLETED', ?)", key, Timestamp.from(createdAt));
    }

    private boolean exists(String key) {
        return jdbc.queryForObject("select count(*) from idempotency_keys where idempotency_key = ? and scope = 'purge-it'",
                Integer.class, key) == 1;
    }

    @Test
    void keysOlderThanTheRetentionGoAndASecondRunDeletesNothing() {
        String stamp = String.valueOf(System.nanoTime());
        key("old-" + stamp, NOW.minus(Duration.ofDays(8)));
        key("young-" + stamp, NOW.minus(Duration.ofDays(6)));
        IdempotencyPurger purger = new IdempotencyPurger(repository, Clock.fixed(NOW, ZoneOffset.UTC), 7);

        assertThat((Integer) tx.execute(s -> purger.purge())).isEqualTo(1);
        assertThat((Integer) tx.execute(s -> purger.purge())).isZero();

        assertThat(exists("old-" + stamp)).isFalse();
        assertThat(exists("young-" + stamp)).isTrue();
        jdbc.update("delete from idempotency_keys where scope = 'purge-it'");
    }
}
