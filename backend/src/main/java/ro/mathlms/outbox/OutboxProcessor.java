package ro.mathlms.outbox;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Duration;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Drains up to one batch of due outbox events, each claimed and handled in its own new transaction (the dispatcher's
 * {@code @Scheduled} tick is not transactional; tests call this directly). A handler failure is contained to its own
 * row — attempt counted, backed off or dead-lettered — and a broken transaction on one event can no longer roll back
 * the events already sent before it, which would send their emails a second time.
 */
@Component
public class OutboxProcessor {

    private static final Logger log = LoggerFactory.getLogger(OutboxProcessor.class);

    private final OutboxEventRepository repository;
    private final OutboxHandlerRegistry registry;
    private final TransactionTemplate eventTransaction;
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
        this.eventTransaction = new TransactionTemplate(transactionManager);
        this.eventTransaction.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        this.batchSize = batchSize;
        this.maxAttempts = maxAttempts;
        this.baseBackoff = Duration.ofSeconds(baseBackoffSeconds);
    }

    /** @return how many events were claimed this run (0 when the queue is drained) */
    public int processBatch() {
        int claimed = 0;
        Set<Long> seen = new HashSet<>();
        while (claimed < batchSize) {
            Boolean handled;
            try {
                handled = eventTransaction.execute(status -> processOne(seen));
            } catch (RuntimeException e) {
                // The event's transaction itself failed (not its handler): it stays due; stop until the next tick.
                log.error("Outbox event transaction failed; the event stays queued: {}", e.toString());
                break;
            }
            if (!Boolean.TRUE.equals(handled)) {
                break;
            }
            claimed++;
        }
        return claimed;
    }

    /**
     * Claims and handles one due event; false when there is none, or when the next due one was already tried in this
     * run (a failure due again at once waits for the next run, as before).
     */
    private boolean processOne(Set<Long> seen) {
        List<OutboxEvent> claimed = repository.claimBatch(1);
        if (claimed.isEmpty()) {
            return false;
        }
        OutboxEvent event = claimed.get(0);
        if (event.getId() != null && !seen.add(event.getId())) {
            return false;
        }
        try {
            registry.handlerFor(event.getEventType()).handle(event.getPayload());
            event.markDone();
        } catch (OutboxDeferredException deferred) {
            event.deferUntil(deferred.retryAt());
        } catch (Exception e) {
            event.recordFailure(e, maxAttempts, baseBackoff);
            if (event.getStatus() == OutboxStatus.DEAD) {
                log.error("Outbox event {} ({}) dead-lettered after {} attempts: {}",
                        event.getId(), event.getEventType(), event.getAttempts(), e.toString());
            } else {
                log.warn("Outbox event {} ({}) failed attempt {}, will retry: {}",
                        event.getId(), event.getEventType(), event.getAttempts(), e.toString());
            }
        }
        return true;
    }
}
