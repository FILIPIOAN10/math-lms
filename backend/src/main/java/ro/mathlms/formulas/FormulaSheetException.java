package ro.mathlms.formulas;

import org.springframework.http.HttpStatus;
import ro.mathlms.common.DomainException;

/** A rule of the formula sheet broken (400) or a row that is not the student's (404). */
public class FormulaSheetException extends DomainException {

    public FormulaSheetException(HttpStatus status, String message) {
        super(status, message);
    }

    public static FormulaSheetException invalid(String message) {
        return new FormulaSheetException(HttpStatus.BAD_REQUEST, message);
    }

    public static FormulaSheetException notFound() {
        return new FormulaSheetException(HttpStatus.NOT_FOUND, "Formula nu există în fișa ta.");
    }
}
