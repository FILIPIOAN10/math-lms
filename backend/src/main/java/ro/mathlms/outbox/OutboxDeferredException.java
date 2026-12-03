package ro.mathlms.outbox;

import java.time.Instant;

/** A handler may leave an event pending until a known future time without spending a retry. */
public final class OutboxDeferredException extends RuntimeException {
    private final Instant retryAt;

    public OutboxDeferredException(Instant retryAt, String reason) {
        super(reason);
        this.retryAt = retryAt;
    }

    public Instant retryAt() {
        return retryAt;
    }
}
