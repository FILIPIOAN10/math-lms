package ro.mathlms.glossary;

import org.springframework.http.HttpStatus;
import ro.mathlms.common.DomainException;

/** A term already in the dictionary (409), or a term or chapter that is not there (404). */
public class GlossaryException extends DomainException {

    private GlossaryException(HttpStatus status, String message) {
        super(status, message);
    }

    static GlossaryException exists(String term) {
        return new GlossaryException(HttpStatus.CONFLICT, "„" + term + "” e deja în dicționar.");
    }

    static GlossaryException notFound() {
        return new GlossaryException(HttpStatus.NOT_FOUND, "Termenul nu mai e în dicționar.");
    }

    static GlossaryException noChapter() {
        return new GlossaryException(HttpStatus.NOT_FOUND, "Capitolul nu mai există.");
    }
}
