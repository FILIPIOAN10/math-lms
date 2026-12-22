package ro.mathlms.ingest;

import org.springframework.http.HttpStatus;
import ro.mathlms.common.DomainException;

/** The AI could not propose chapters right now; the message is worded for the teacher (a 503). */
public class ChapterSuggestionException extends DomainException {
    public ChapterSuggestionException(String message) {
        super(HttpStatus.SERVICE_UNAVAILABLE, message);
    }
}
