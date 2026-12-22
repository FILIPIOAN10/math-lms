package ro.mathlms.recap;

import org.springframework.http.HttpStatus;
import ro.mathlms.common.DomainException;

/** No collection exercise with that id (404). */
public class RecapNotFoundException extends DomainException {
    public RecapNotFoundException(Long id) {
        super(HttpStatus.NOT_FOUND, "Exercițiul " + id + " nu există în culegere.");
    }
}
