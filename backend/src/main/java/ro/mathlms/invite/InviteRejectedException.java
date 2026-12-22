package ro.mathlms.invite;

import org.springframework.http.HttpStatus;
import ro.mathlms.common.DomainException;

/** The teacher asked for a link that does not fit, e.g. a parent link for a student who already has a parent. */
public class InviteRejectedException extends DomainException {
    public InviteRejectedException(String message) {
        super(HttpStatus.CONFLICT, message);
    }
}
