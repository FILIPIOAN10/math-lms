package ro.mathlms.idempotency;

import org.springframework.http.HttpStatus;
import ro.mathlms.common.DomainException;

/**
 * A request with the same {@code Idempotency-Key} is still being processed.
 * The client should retry after a short delay, when the original response will
 * be replayed. Mapped to HTTP 409.
 */
public class IdempotencyConflictException extends DomainException {

    public IdempotencyConflictException(String message) {
        super(HttpStatus.CONFLICT, message);
    }

    @Override
    public String body() {
        return "Lucrarea se trimite chiar acum. Reîncearcă peste câteva secunde.";
    }
}
