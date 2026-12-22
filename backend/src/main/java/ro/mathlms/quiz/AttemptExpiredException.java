package ro.mathlms.quiz;

import org.springframework.http.HttpStatus;

/** The attempt's time ran out: no more answers are accepted (HTTP 409). Submitting is still allowed. */
public class AttemptExpiredException extends InvalidQuizException {
    public AttemptExpiredException() {
        super(HttpStatus.CONFLICT, "Timpul pentru acest test a expirat");
    }
}
