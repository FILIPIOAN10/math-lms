package ro.mathlms.simulation;

import org.springframework.http.HttpStatus;
import ro.mathlms.common.DomainException;

/** A simulation that cannot be done now (weekly limit, bank too small, nothing to self-grade): a 409 with the reason. */
public class SimulationException extends DomainException {

    public SimulationException(String message) {
        super(HttpStatus.CONFLICT, message);
    }
}
