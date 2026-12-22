package ro.mathlms.ingest;

import org.springframework.http.HttpStatus;
import ro.mathlms.common.DomainException;

/** The import is not in a state for that (still being read, quiz already made): 409 with the reason, in Romanian. */
public class AiImportConflictException extends DomainException {

    public AiImportConflictException(String message) {
        super(HttpStatus.CONFLICT, message);
    }
}
