package ro.mathlms.review;

import org.springframework.http.HttpStatus;
import ro.mathlms.common.DomainException;

/** A review answer that does not fit today's queue; the message is shown as is (Romanian). */
public class InvalidReviewException extends DomainException {

    public InvalidReviewException(String message) {
        super(HttpStatus.CONFLICT, message);
    }
}
