package ro.mathlms.outbox;

import org.junit.jupiter.api.Test;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionSystemException;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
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
        processor = processor(20);
    }

    private OutboxProcessor processor(int batchSize) {
        return new OutboxProcessor(repository, new OutboxHandlerRegistry(List.of(handler)), transactions, batchSize, 2, 0);
    }

    @Test
    void aSuccessfulHandlerMarksTheEventDone() {
        OutboxEvent event = OutboxEvent.of("T", "{\"id\":1}");
        when(repository.claimBatch(1)).thenReturn(List.of(event), List.of());

        assertThat(processor.processBatch()).isEqualTo(1);

        verify(handler).handle("{\"id\":1}");
        assertThat(event.getStatus()).isEqualTo(OutboxStatus.DONE);
    }

    @Test
    void eachEventIsClaimedAndHandledInItsOwnTransaction() {
        when(repository.claimBatch(1)).thenReturn(List.of(OutboxEvent.of("T", "a")), List.of(OutboxEvent.of("T", "b")),
                List.of());

        assertThat(processor.processBatch()).isEqualTo(2);

        verify(transactions, times(3)).getTransaction(any()); // two events, then the look that finds none
        verify(transactions, times(3)).commit(any());
        verify(repository, never()).claimBatch(org.mockito.ArgumentMatchers.intThat(n -> n != 1));
    }

    @Test
    void aBrokenTransactionStopsTheRunButKeepsTheEventsAlreadyCommitted() {
        OutboxEvent first = OutboxEvent.of("T", "first");
        OutboxEvent second = OutboxEvent.of("T", "second");
        when(repository.claimBatch(1)).thenReturn(List.of(first), List.of(second), List.of());
        doNothing().doThrow(new TransactionSystemException("commit failed")).when(transactions).commit(any());

        assertThat(processor.processBatch()).isEqualTo(1);

        assertThat(first.getStatus()).isEqualTo(OutboxStatus.DONE); // committed on its own, never rolled back
        verify(repository, times(2)).claimBatch(1); // the run stopped after the failed one
    }

    @Test
    void aFailingHandlerOnlyAffectsItsOwnRow() {
        OutboxEvent bad = OutboxEvent.of("T", "bad");
        OutboxEvent good = OutboxEvent.of("T", "good");
        doThrow(new IllegalStateException("smtp down")).when(handler).handle("bad");
        when(repository.claimBatch(anyInt())).thenReturn(List.of(bad), List.of(good), List.of());

        processor.processBatch();

        assertThat(bad.getStatus()).isEqualTo(OutboxStatus.PENDING);
        assertThat(bad.getAttempts()).isEqualTo(1);
        assertThat(good.getStatus()).isEqualTo(OutboxStatus.DONE);
    }

    @Test
    void repeatedFailuresEndInTheDeadLetterState() {
        OutboxEvent bad = withId(OutboxEvent.of("T", "bad"), 9L);
        doThrow(new IllegalStateException("smtp down")).when(handler).handle("bad");
        when(repository.claimBatch(anyInt())).thenReturn(List.of(bad)); // backoff 0: due again at once

        processor.processBatch();
        assertThat(bad.getAttempts()).isEqualTo(1); // one try per event per run
        processor.processBatch(); // max-attempts is 2

        assertThat(bad.getStatus()).isEqualTo(OutboxStatus.DEAD);
    }

    private static OutboxEvent withId(OutboxEvent event, long id) {
        org.springframework.test.util.ReflectionTestUtils.setField(event, "id", id);
        return event;
    }

    @Test
    void anUnknownEventTypeFailsThatRowInsteadOfTheBatch() {
        OutboxEvent unknown = OutboxEvent.of("MYSTERY", "{}");
        when(repository.claimBatch(anyInt())).thenReturn(List.of(unknown), List.of());

        processor.processBatch();

        assertThat(unknown.getAttempts()).isEqualTo(1);
        assertThat(unknown.getLastError()).contains("No OutboxHandler registered");
    }

    @Test
    void oneRunHandlesAtMostTheBatchSize() {
        when(repository.claimBatch(1)).thenAnswer(invocation -> List.of(OutboxEvent.of("T", "x")));

        assertThat(processor(3).processBatch()).isEqualTo(3);
    }

    @Test
    void anEmptyQueueClaimsNothing() {
        when(repository.claimBatch(anyInt())).thenReturn(List.of());

        assertThat(processor.processBatch()).isZero();
    }
}
