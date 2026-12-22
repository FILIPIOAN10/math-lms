package ro.mathlms.invite;

import org.springframework.http.HttpStatus;
import ro.mathlms.common.DomainException;

/** The class, student or invite link does not exist. */
public class InviteNotFoundException extends DomainException {
    public InviteNotFoundException(String message) {
        super(HttpStatus.NOT_FOUND, message);
    }
}
