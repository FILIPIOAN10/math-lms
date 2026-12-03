package ro.mathlms.formulas;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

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

    @RestControllerAdvice
    public static class Handler {

        @ExceptionHandler(FormulaSheetException.class)
        public ResponseEntity<String> handle(FormulaSheetException ex) {
            return ResponseEntity.status(ex.status).body(ex.getMessage());
        }
    }
}
