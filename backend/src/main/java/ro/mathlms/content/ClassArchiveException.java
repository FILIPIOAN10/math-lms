package ro.mathlms.content;

import org.springframework.http.HttpStatus;
import ro.mathlms.common.DomainException;

/** A 409 about the archive: a change to a class that is in it (it can only be read), or a move that was already made. */
public class ClassArchiveException extends DomainException {
    public ClassArchiveException(String message) {
        super(HttpStatus.CONFLICT, message);
    }

    /** Somebody tried to change an archived class, or something inside it. */
    public static ClassArchiveException readOnly(String className) {
        return new ClassArchiveException("Clasa „" + className + "” e în arhivă: se poate doar citi. "
                + "Ca să schimbi ceva, scoate-o întâi din arhivă, din pagina Clase.");
    }
}
