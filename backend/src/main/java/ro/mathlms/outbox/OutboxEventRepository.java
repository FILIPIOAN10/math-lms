package ro.mathlms.outbox;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

public interface OutboxEventRepository extends JpaRepository<OutboxEvent, Long> {

    /**
     * Claims the next due event with an id above {@code afterId}, so one run walks the queue once in id order and
     * tries each event at most once (a failure due again at once waits for the next run, without blocking the events
     * behind it). {@code FOR UPDATE SKIP LOCKED} lets several dispatcher instances (or ticks) drain the table in
     * parallel without ever handing the same row to two of them; the lock lasts until the event's own transaction
     * ends, by which point the row has been marked DONE or rescheduled.
     */
    @Query(value = """
            SELECT * FROM outbox_event
            WHERE status = 'PENDING' AND next_attempt_at <= now() AND id > :afterId
            ORDER BY id
            LIMIT 1
            FOR UPDATE SKIP LOCKED
            """, nativeQuery = true)
    Optional<OutboxEvent> claimNextAfter(@Param("afterId") long afterId);

    long countByStatus(OutboxStatus status);

    List<OutboxEvent> findByEventTypeOrderById(String eventType);

    boolean existsByEventTypeAndPayloadAndStatus(String eventType, String payload, OutboxStatus status);

    /** Housekeeping: finished rows are only history. DEAD rows are kept — they need a human. */
    @Modifying
    @Query("delete from OutboxEvent e where e.status = ro.mathlms.outbox.OutboxStatus.DONE and e.updatedAt < :before")
    int deleteDoneBefore(@Param("before") Instant before);
}
