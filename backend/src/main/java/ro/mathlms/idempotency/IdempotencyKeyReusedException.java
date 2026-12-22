package ro.mathlms.idempotency;

import org.springframework.http.HttpStatus;
import ro.mathlms.common.DomainException;

/**
 * The same {@code Idempotency-Key} was sent with a different request body, so it
 * cannot safely be treated as a retry. Mapped to HTTP 422.
 */
public class IdempotencyKeyReusedException extends DomainException {

    public IdempotencyKeyReusedException(String message) {
        super(HttpStatus.UNPROCESSABLE_CONTENT, message);
    }

    @Override
    public String body() {
        return "Cererea a fost deja trimisă cu alt conținut.";
    }
}
