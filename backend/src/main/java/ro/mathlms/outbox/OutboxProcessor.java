package ro.mathlms.outbox;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Duration;

/**
 * Drains up to one batch of due outbox events (the dispatcher's {@code @Scheduled} tick is not transactional; tests call
 * this directly). Each event is claimed in a transaction of its own, so a failure cannot roll back the events already
 * sent before it, which would send their emails a second time.
 *
 * <p>Its handler runs in another one, inside it. A {@code @Transactional} handler that throws marks the transaction it
 * runs in for rollback; were that the event's, the failed attempt (or the later time a handler asked for) would be undone
 * with it: the event would stay due, first in the queue, and nothing behind it would ever be sent.
 */
@Component
public class OutboxProcessor {

    private static final Logger log = LoggerFactory.getLogger(OutboxProcessor.class);

    private final OutboxEventRepository repository;
    private final OutboxHandlerRegistry registry;
    private final TransactionTemplate eventTransaction;
    private final TransactionTemplate handlerTransaction;
    private final int batchSize;
    private final int maxAttempts;
    private final Duration baseBackoff;

    public OutboxProcessor(OutboxEventRepository repository, OutboxHandlerRegistry registry,
                           PlatformTransactionManager transactionManager,
                           @Value("${app.outbox.batch-size:20}") int batchSize,
                           @Value("${app.outbox.max-attempts:8}") int maxAttempts,
                           @Value("${app.outbox.base-backoff-seconds:30}") long baseBackoffSeconds) {
        this.repository = repository;
        this.registry = registry;
        this.eventTransaction = newTransaction(transactionManager);
        this.handlerTransaction = newTransaction(transactionManager);
        this.batchSize = batchSize;
        this.maxAttempts = maxAttempts;
        this.baseBackoff = Duration.ofSeconds(baseBackoffSeconds);
    }

    private static TransactionTemplate newTransaction(PlatformTransactionManager transactionManager) {
        TransactionTemplate template = new TransactionTemplate(transactionManager);
        template.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        return template;
    }

    /** @return how many events were claimed this run (0 when the queue is drained) */
    public int processBatch() {
        int claimed = 0;
        long[] lastId = {0L}; // the run moves forward through the queue, one event after another
        while (claimed < batchSize) {
            long previousId = lastId[0];
            try {
                if (!Boolean.TRUE.equals(eventTransaction.execute(status -> processOne(lastId)))) {
                    break;
                }
            } catch (RuntimeException e) {
                // The event's own transaction failed, not its handler. Only that event is held back, unless the database
                // does not answer at all: then stop until the next tick.
                if (lastId[0] == previousId || !countBrokenTransaction(lastId[0], e)) {
                    log.error("Outbox run stopped, its events stay queued: {}", e.toString());
                    break;
                }
            }
            claimed++;
        }
        return claimed;
    }

    /** Counts the attempt whose transaction could not be committed, so the event backs off like any other failure. */
    private boolean countBrokenTransaction(long id, RuntimeException error) {
        try {
            eventTransaction.executeWithoutResult(status -> repository.findById(id)
                    .filter(event -> event.getStatus() == OutboxStatus.PENDING) // it may have gone through after all
                    .ifPresent(event -> recordFailure(event, error)));
            return true;
        } catch (RuntimeException e) {
            return false;
        }
    }

    /** Claims and handles the next due event after {@code lastId[0]}; false when there is none. */
    private boolean processOne(long[] lastId) {
        OutboxEvent event = repository.claimNextAfter(lastId[0]).orElse(null);
        if (event == null) {
            return false;
        }
        if (event.getId() != null) {
            lastId[0] = event.getId();
        }
        try {
            handlerTransaction.executeWithoutResult(status ->
                    registry.handlerFor(event.getEventType()).handle(event.getPayload()));
            event.markDone();
        } catch (OutboxDeferredException deferred) {
            event.deferUntil(deferred.retryAt());
        } catch (Exception e) {
            recordFailure(event, e);
        }
        return true;
    }

    private void recordFailure(OutboxEvent event, Exception error) {
        event.recordFailure(error, maxAttempts, baseBackoff);
        if (event.getStatus() == OutboxStatus.DEAD) {
            log.error("Outbox event {} ({}) dead-lettered after {} attempts: {}",
                    event.getId(), event.getEventType(), event.getAttempts(), error.toString());
        } else {
            log.warn("Outbox event {} ({}) failed attempt {}, will retry: {}",
                    event.getId(), event.getEventType(), event.getAttempts(), error.toString());
        }
    }
}
