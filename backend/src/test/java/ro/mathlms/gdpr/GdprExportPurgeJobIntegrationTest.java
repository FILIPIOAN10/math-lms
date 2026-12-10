package ro.mathlms.gdpr;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The nightly export purge on real Postgres: a READY archive past its date loses its bytes and becomes EXPIRED (the
 * row stays as the record of the answer); a fresh one and a still-PENDING one are kept; a second run changes nothing.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class GdprExportPurgeJobIntegrationTest {

    @Autowired private GdprExportPurgeJob job;
    @Autowired private GdprExportRequests requests;
    @Autowired private GdprExportRepository repository;
    @Autowired private UserRepository userRepository;
    @Autowired private Clock clock;

    private Long account(String who) {
        return userRepository.save(new User(who + "-" + System.nanoTime() + "@scoala.ro", who, Role.STUDENT)).getId();
    }

    private GdprExport export(Long userId, Instant readyAt) {
        GdprExport export = new GdprExport(userId, readyAt.minusSeconds(60));
        export.ready(new byte[] {1, 2, 3}, readyAt);
        return repository.save(export);
    }

    @Test
    void anArchivePastItsDateLosesItsBytesAndTheRestStay() {
        Instant now = clock.instant();
        GdprExport old = export(account("veche"), now.minus(GdprExport.TTL).minus(Duration.ofHours(1)));
        GdprExport fresh = export(account("noua"), now.minus(Duration.ofDays(1)));
        GdprExport pending = repository.save(new GdprExport(account("in-lucru"), now));

        job.purge();

        GdprExport expired = repository.findById(old.getId()).orElseThrow();
        assertThat(expired.getStatus()).isEqualTo(GdprExport.Status.EXPIRED);
        assertThat(expired.getArchive()).isNull();
        GdprExport kept = repository.findById(fresh.getId()).orElseThrow();
        assertThat(kept.getStatus()).isEqualTo(GdprExport.Status.READY);
        assertThat(kept.getArchive()).containsExactly(1, 2, 3);
        assertThat(repository.findById(pending.getId()).orElseThrow().getStatus()).isEqualTo(GdprExport.Status.PENDING);

        assertThat(requests.purgeExpired()).isZero(); // the second night finds nothing more to drop
    }
}
