package ro.mathlms.mistakes;

import org.springframework.http.HttpStatus;
import ro.mathlms.common.DomainException;

/** A notebook request that cannot be done now (a retry whose key is still hidden, a bad answer shape): a 409. */
public class MistakeNotebookException extends DomainException {

    public MistakeNotebookException(String message) {
        super(HttpStatus.CONFLICT, message);
    }
}
