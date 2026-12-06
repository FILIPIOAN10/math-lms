package ro.mathlms.outbox;

import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionSystemException;

import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class OutboxProcessorTest {

    private final OutboxEventRepository repository = mock(OutboxEventRepository.class);
    private final OutboxHandler handler = mock(OutboxHandler.class);
    private final PlatformTransactionManager transactions = mock(PlatformTransactionManager.class);
    private final OutboxProcessor processor;

    OutboxProcessorTest() {
        when(handler.eventType()).thenReturn("T");
        when(repository.claimNextAfter(anyLong())).thenReturn(Optional.empty());
        processor = processor(20);
    }

    private OutboxProcessor processor(int batchSize) {
        return new OutboxProcessor(repository, new OutboxHandlerRegistry(List.of(handler)), transactions, batchSize, 2, 0);
    }

    private static OutboxEvent event(long id, String type, String payload) {
        OutboxEvent event = OutboxEvent.of(type, payload);
        ReflectionTestUtils.setField(event, "id", id);
        return event;
    }

    /** The queue in id order, as the database hands it out: the next due event after the one handled last. */
    private void queue(OutboxEvent... events) {
        when(repository.claimNextAfter(anyLong())).thenAnswer(invocation -> {
            long after = invocation.getArgument(0);
            for (OutboxEvent e : events) {
                if (e.getId() > after && e.getStatus() == OutboxStatus.PENDING) return Optional.of(e);
            }
            return Optional.empty();
        });
    }

    @Test
    void aSuccessfulHandlerMarksTheEventDone() {
        OutboxEvent event = event(1, "T", "{\"id\":1}");
        queue(event);

        assertThat(processor.processBatch()).isEqualTo(1);

        verify(handler).handle("{\"id\":1}");
        assertThat(event.getStatus()).isEqualTo(OutboxStatus.DONE);
    }

    @Test
    void eachEventIsClaimedAndHandledInItsOwnTransaction() {
        queue(event(1, "T", "a"), event(2, "T", "b"));

        assertThat(processor.processBatch()).isEqualTo(2);

        verify(transactions, times(3)).getTransaction(any()); // two events, then the look that finds none
        verify(transactions, times(3)).commit(any());
    }

    @Test
    void aBrokenTransactionStopsTheRunButKeepsTheEventsAlreadyCommitted() {
        OutboxEvent first = event(1, "T", "first");
        queue(first, event(2, "T", "second"));
        doNothing().doThrow(new TransactionSystemException("commit failed")).when(transactions).commit(any());

        assertThat(processor.processBatch()).isEqualTo(1);

        assertThat(first.getStatus()).isEqualTo(OutboxStatus.DONE); // committed on its own, never rolled back
        verify(repository, times(2)).claimNextAfter(anyLong()); // the run stopped after the failed one
    }

    @Test
    void aFailingHandlerOnlyAffectsItsOwnRow() {
        OutboxEvent bad = event(1, "T", "bad");
        OutboxEvent good = event(2, "T", "good");
        doThrow(new IllegalStateException("smtp down")).when(handler).handle("bad");
        queue(bad, good);

        processor.processBatch();

        assertThat(bad.getStatus()).isEqualTo(OutboxStatus.PENDING);
        assertThat(bad.getAttempts()).isEqualTo(1);
        assertThat(good.getStatus()).isEqualTo(OutboxStatus.DONE);
    }

    @Test
    void aFailureDueAgainAtOnceIsTriedOncePerRunAndDoesNotBlockTheEventsBehindIt() {
        OutboxEvent bad = event(1, "T", "bad"); // backoff 0: due again at once, and first in the queue
        OutboxEvent good = event(2, "T", "good");
        doThrow(new IllegalStateException("smtp down")).when(handler).handle("bad");
        queue(bad, good);

        assertThat(processor.processBatch()).isEqualTo(2);

        assertThat(bad.getAttempts()).isEqualTo(1);
        assertThat(good.getStatus()).isEqualTo(OutboxStatus.DONE);
    }

    @Test
    void repeatedFailuresEndInTheDeadLetterState() {
        OutboxEvent bad = event(9, "T", "bad");
        doThrow(new IllegalStateException("smtp down")).when(handler).handle("bad");
        queue(bad);

        processor.processBatch();
        processor.processBatch(); // max-attempts is 2

        assertThat(bad.getStatus()).isEqualTo(OutboxStatus.DEAD);
    }

    @Test
    void anUnknownEventTypeFailsThatRowInsteadOfTheBatch() {
        OutboxEvent unknown = event(1, "MYSTERY", "{}");
        queue(unknown);

        processor.processBatch();

        assertThat(unknown.getAttempts()).isEqualTo(1);
        assertThat(unknown.getLastError()).contains("No OutboxHandler registered");
    }

    @Test
    void oneRunHandlesAtMostTheBatchSize() {
        queue(event(1, "T", "a"), event(2, "T", "b"), event(3, "T", "c"), event(4, "T", "d"));

        assertThat(processor(3).processBatch()).isEqualTo(3);
    }

    @Test
    void anEmptyQueueClaimsNothing() {
        assertThat(processor.processBatch()).isZero();
    }
}
