package ro.mathlms.formulas;

import org.springframework.http.HttpStatus;

/** A rule of the formula sheet broken (400) or a row that is not the student's (404). */
public class FormulaSheetException extends RuntimeException {

    private final HttpStatus status;

    public FormulaSheetException(HttpStatus status, String message) {
        super(message);
        this.status = status;
    }

    public static FormulaSheetException invalid(String message) {
        return new FormulaSheetException(HttpStatus.BAD_REQUEST, message);
    }

    public static FormulaSheetException notFound() {
        return new FormulaSheetException(HttpStatus.NOT_FOUND, "Formula nu există în fișa ta.");
    }

    public HttpStatus status() {
        return status;
    }
}
