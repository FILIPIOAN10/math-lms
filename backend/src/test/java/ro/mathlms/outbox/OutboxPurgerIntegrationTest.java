package ro.mathlms.outbox;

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
 * The nightly outbox purge on real Postgres, with a fixed clock set long before any other test's rows: DONE rows past
 * the retention go; young DONE rows, PENDING rows and DEAD rows (they need a human) stay; a second run deletes
 * nothing; switched off, the scheduled entry point does nothing.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class OutboxPurgerIntegrationTest {

    private static final Instant NOW = Instant.parse("2001-03-10T03:30:00Z");

    @Autowired private OutboxEventRepository repository;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private TransactionTemplate tx;

    private Long row(String status, Instant updatedAt) {
        return jdbc.queryForObject("insert into outbox_event (event_type, payload, status, created_at, updated_at)"
                        + " values ('PURGE_IT', 'x', ?, ?, ?) returning id", Long.class, status,
                Timestamp.from(updatedAt), Timestamp.from(updatedAt));
    }

    private boolean exists(Long id) {
        return repository.existsById(id);
    }

    private OutboxPurger purger(boolean enabled) {
        return new OutboxPurger(repository, Clock.fixed(NOW, ZoneOffset.UTC), enabled, 14);
    }

    @Test
    void onlyOldFinishedRowsGoAndASecondRunDeletesNothing() {
        Long oldDone = row("DONE", NOW.minus(Duration.ofDays(15)));
        Long youngDone = row("DONE", NOW.minus(Duration.ofDays(13)));
        Long oldDead = row("DEAD", NOW.minus(Duration.ofDays(30)));
        Long oldPending = row("PENDING", NOW.minus(Duration.ofDays(30)));
        try {
            assertThat((Integer) tx.execute(s -> purger(true).purge())).isEqualTo(1);
            assertThat((Integer) tx.execute(s -> purger(true).purge())).isZero();

            assertThat(exists(oldDone)).isFalse();
            assertThat(exists(youngDone)).isTrue();
            assertThat(exists(oldDead)).isTrue();
            assertThat(exists(oldPending)).isTrue();
        } finally {
            jdbc.update("delete from outbox_event where event_type = 'PURGE_IT'");
        }
    }

    @Test
    void theScheduleRespectsTheSwitch() {
        Long oldDone = row("DONE", NOW.minus(Duration.ofDays(15)));
        try {
            purger(false).purgeOnSchedule();
            assertThat(exists(oldDone)).isTrue();

            tx.executeWithoutResult(s -> purger(true).purgeOnSchedule());
            assertThat(exists(oldDone)).isFalse();
        } finally {
            jdbc.update("delete from outbox_event where event_type = 'PURGE_IT'");
        }
    }
}
