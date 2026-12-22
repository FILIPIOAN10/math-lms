package ro.mathlms.common;

import org.springframework.http.HttpStatus;

import java.util.Map;

/**
 * A refusal any controller may answer: the status says what kind it is, and the message is a sentence the screens show
 * as it is. {@link DomainExceptionHandler} turns every subclass into that response, so a new one needs no change there.
 */
public abstract class DomainException extends RuntimeException {

    private final HttpStatus status;

    protected DomainException(HttpStatus status, String message) {
        super(message);
        this.status = status;
    }

    public HttpStatus status() {
        return status;
    }

    /** What the screen is told; an exception whose own message is internal answers with its own sentence. */
    public String body() {
        return getMessage();
    }

    /** What travels with the refusal besides the sentence (the counts a confirm dialog shows). */
    public Map<String, String> headers() {
        return Map.of();
    }
}
