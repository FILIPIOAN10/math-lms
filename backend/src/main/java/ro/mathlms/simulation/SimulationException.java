package ro.mathlms.simulation;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/** A simulation that cannot be done now (weekly limit, bank too small, nothing to self-grade): a 409 with the reason. */
public class SimulationException extends RuntimeException {

    public SimulationException(String message) {
        super(message);
    }

    @RestControllerAdvice
    public static class Handler {

        @ExceptionHandler(SimulationException.class)
        public ResponseEntity<String> handle(SimulationException ex) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(ex.getMessage());
        }
    }
}
