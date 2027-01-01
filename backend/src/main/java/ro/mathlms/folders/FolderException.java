package ro.mathlms.folders;

import org.springframework.http.HttpStatus;
import ro.mathlms.common.DomainException;

/** A folder or test that is not there, or not theirs (404); a name taken or a place that cannot be (409). */
public class FolderException extends DomainException {

    private FolderException(HttpStatus status, String message) {
        super(status, message);
    }

    static FolderException notFound() {
        return new FolderException(HttpStatus.NOT_FOUND, "Folderul nu mai există.");
    }

    static FolderException noTest() {
        return new FolderException(HttpStatus.NOT_FOUND, "Unul dintre teste nu mai există. Reîncarcă pagina.");
    }

    static FolderException exists(String name) {
        return new FolderException(HttpStatus.CONFLICT, "Ai deja aici un folder „" + name + "”.");
    }

    static FolderException insideItself() {
        return new FolderException(HttpStatus.CONFLICT, "Un folder nu poate sta în el însuși.");
    }
}
