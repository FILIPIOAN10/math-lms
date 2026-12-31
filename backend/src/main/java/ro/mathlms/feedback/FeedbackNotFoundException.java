package ro.mathlms.feedback;

import org.springframework.http.HttpStatus;
import ro.mathlms.common.DomainException;

/** No such message, or its author's account was erased meanwhile and the message with it. */
public class FeedbackNotFoundException extends DomainException {

    public FeedbackNotFoundException(Long id) {
        super(HttpStatus.NOT_FOUND, "No feedback with id " + id);
    }
}
