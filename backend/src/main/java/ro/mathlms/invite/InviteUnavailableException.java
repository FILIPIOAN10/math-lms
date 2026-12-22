package ro.mathlms.invite;

import org.springframework.http.HttpStatus;
import ro.mathlms.common.DomainException;

/** The invite link can no longer be used (unknown, revoked, expired or full); the message says which, in Romanian. */
public class InviteUnavailableException extends DomainException {
    public InviteUnavailableException(String message) {
        super(HttpStatus.GONE, message);
    }
}
