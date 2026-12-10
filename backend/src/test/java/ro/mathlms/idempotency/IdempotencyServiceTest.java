package ro.mathlms.idempotency;

import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.ResponseEntity;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * The paths the hand-in test does not reach: no key runs unguarded, a failed action frees the key, a lost race replays
 * the winner, an in-flight key is a conflict until it goes stale (then it is reclaimed), and a stored response that
 * cannot be read is a conflict rather than a 500. Time comes from a fixed clock.
 */
class IdempotencyServiceTest {

    private static final Instant NOW = Instant.parse("2026-12-10T10:00:00Z");
    private static final String SCOPE = "submit:1";

    private final IdempotencyKeyRepository repository = mock(IdempotencyKeyRepository.class);
    private final IdempotencyService service = new IdempotencyService(repository, Clock.fixed(NOW, ZoneOffset.UTC));
    private final AtomicInteger runs = new AtomicInteger();

    private ResponseEntity<Map> run(String key, Object request) {
        return service.runIdempotent(key, SCOPE, request, Map.class, () -> {
            runs.incrementAndGet();
            return ResponseEntity.status(201).body(Map.of("score", 7));
        });
    }

    /** The row a first call with {@code request} would have stored. */
    private IdempotencyKey storedFor(Object request, Instant createdAt) {
        IdempotencyKey[] saved = new IdempotencyKey[1];
        when(repository.saveAndFlush(any())).thenAnswer(inv -> saved[0] = inv.getArgument(0));
        IdempotencyService probe = new IdempotencyService(repository, Clock.fixed(NOW, ZoneOffset.UTC));
        probe.runIdempotent("probe", SCOPE, request, Map.class, () -> ResponseEntity.ok(Map.of()));
        IdempotencyKey row = new IdempotencyKey("k", SCOPE, saved[0].getRequestHash());
        ReflectionTestUtils.setField(row, "createdAt", createdAt);
        return row;
    }

    @Test
    void withoutAKeyTheWorkRunsEveryTimeAndNothingIsStored() {
        run(null, Map.of("a", 1));
        run(" ", Map.of("a", 1));

        assertThat(runs).hasValue(2);
        verify(repository, never()).saveAndFlush(any());
    }

    @Test
    void aFailedActionFreesTheKeySoTheRetryCanRun() {
        when(repository.findByIdempotencyKeyAndScope("k", SCOPE)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.runIdempotent("k", SCOPE, Map.of("a", 1), Map.class, () -> {
            throw new IllegalStateException("boom");
        })).hasMessage("boom");

        verify(repository).delete(any(IdempotencyKey.class));
    }

    @Test
    void losingTheClaimRaceReplaysTheWinnersResponse() {
        IdempotencyKey winner = storedFor(Map.of("a", 1), NOW);
        winner.complete(201, "{\"score\":9}");
        when(repository.findByIdempotencyKeyAndScope("k", SCOPE)).thenReturn(Optional.empty(), Optional.of(winner));
        when(repository.saveAndFlush(any())).thenThrow(new DataIntegrityViolationException("duplicate key"));

        ResponseEntity<Map> response = run("k", Map.of("a", 1));

        assertThat(response.getStatusCode().value()).isEqualTo(201);
        assertThat(response.getBody()).containsEntry("score", 9);
        assertThat(runs).hasValue(0);
    }

    @Test
    void aRaceWhoseWinnerVanishedIsAConflict() {
        when(repository.findByIdempotencyKeyAndScope("k", SCOPE)).thenReturn(Optional.empty());
        when(repository.saveAndFlush(any())).thenThrow(new DataIntegrityViolationException("duplicate key"));

        assertThatThrownBy(() -> run("k", Map.of("a", 1))).isInstanceOf(IdempotencyConflictException.class);
    }

    @Test
    void aKeyStillInFlightIsAConflictAndTheWorkDoesNotRunTwice() {
        IdempotencyKey inFlight = storedFor(Map.of("a", 1), NOW.minus(Duration.ofSeconds(30)));
        when(repository.findByIdempotencyKeyAndScope("k", SCOPE)).thenReturn(Optional.of(inFlight));

        assertThatThrownBy(() -> run("k", Map.of("a", 1))).isInstanceOf(IdempotencyConflictException.class)
                .hasMessageContaining("still being processed");
        assertThat(runs).hasValue(0);
        verify(repository, never()).delete(inFlight);
    }

    @Test
    void anAbandonedClaimOlderThanTwoMinutesIsReclaimed() {
        IdempotencyKey stale = storedFor(Map.of("a", 1), NOW.minus(Duration.ofMinutes(3)));
        when(repository.findByIdempotencyKeyAndScope("k", SCOPE)).thenReturn(Optional.of(stale));

        assertThatThrownBy(() -> run("k", Map.of("a", 1))).isInstanceOf(IdempotencyConflictException.class)
                .hasMessageContaining("did not complete");
        verify(repository).delete(stale);
        verify(repository).flush();
    }

    @Test
    void anUnreadableStoredResponseIsAConflictNotA500() {
        IdempotencyKey broken = storedFor(Map.of("a", 1), NOW);
        broken.complete(200, "not json");
        when(repository.findByIdempotencyKeyAndScope("k", SCOPE)).thenReturn(Optional.of(broken));

        assertThatThrownBy(() -> run("k", Map.of("a", 1))).isInstanceOf(IdempotencyConflictException.class)
                .hasMessageContaining("could not be read");
    }

    @Test
    void theSameKeyForAnotherRequestIsRefused() {
        IdempotencyKey other = storedFor(Map.of("a", 1), NOW);
        other.complete(200, "{}");
        when(repository.findByIdempotencyKeyAndScope("k", SCOPE)).thenReturn(Optional.of(other));

        assertThatThrownBy(() -> run("k", Map.of("a", 2))).isInstanceOf(IdempotencyKeyReusedException.class);
    }
}
