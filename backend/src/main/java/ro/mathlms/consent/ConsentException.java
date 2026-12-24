package ro.mathlms.consent;

import org.springframework.http.HttpStatus;
import ro.mathlms.common.DomainException;

/** An answer that does not fit where the student's agreement stands, or an incomplete one; shown as is (Romanian). */
public class ConsentException extends DomainException {

    private ConsentException(HttpStatus status, String message) {
        super(status, message);
    }

    static ConsentException conflict(String message) {
        return new ConsentException(HttpStatus.CONFLICT, message);
    }

    static ConsentException invalid(String message) {
        return new ConsentException(HttpStatus.BAD_REQUEST, message);
    }

    /** The parent's link: unknown, or of an address that was changed meanwhile. */
    static ConsentException deadLink() {
        return new ConsentException(HttpStatus.GONE, "Linkul nu mai e valabil: cererea a fost schimbată între timp."
                + " Folosește linkul din cel mai nou email sau roagă copilul să trimită cererea din nou.");
    }
}
