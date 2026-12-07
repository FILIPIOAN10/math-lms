package ro.mathlms.quiz;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/** Maps quiz-layer exceptions to HTTP responses. */
@RestControllerAdvice
public class QuizExceptionHandler {

    @ExceptionHandler(QuizNotFoundException.class)
    public ResponseEntity<String> handleNotFound(QuizNotFoundException ex) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(ex.getMessage());
    }

    /** More specific than {@link InvalidQuizException} (its parent), so Spring picks this one: 409, not 400. */
    @ExceptionHandler(AttemptExpiredException.class)
    public ResponseEntity<String> handleExpired(AttemptExpiredException ex) {
        return ResponseEntity.status(HttpStatus.CONFLICT).body(ex.getMessage());
    }

    /** More specific than {@link QuizInUseException}: the same 409, plus how many handed-in attempts would go. */
    @ExceptionHandler(QuizHasResultsException.class)
    public ResponseEntity<String> handleHasResults(QuizHasResultsException ex) {
        return ResponseEntity.status(HttpStatus.CONFLICT)
                .header(QuizAdminController.HANDED_IN_HEADER, String.valueOf(ex.handedIn()))
                .body(ex.getMessage());
    }

    /** Students are writing the published test right now: the same 409, plus how many attempts are open. */
    @ExceptionHandler(QuizBeingTakenException.class)
    public ResponseEntity<String> handleBeingTaken(QuizBeingTakenException ex) {
        return ResponseEntity.status(HttpStatus.CONFLICT)
                .header(QuizAdminController.IN_PROGRESS_HEADER, String.valueOf(ex.inProgress()))
                .body(ex.getMessage());
    }

    @ExceptionHandler(QuizInUseException.class)
    public ResponseEntity<String> handleInUse(QuizInUseException ex) {
        return ResponseEntity.status(HttpStatus.CONFLICT).body(ex.getMessage());
    }

    @ExceptionHandler(InvalidQuizException.class)
    public ResponseEntity<String> handleInvalid(InvalidQuizException ex) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(ex.getMessage());
    }

    @ExceptionHandler(QuizAccessException.class)
    public ResponseEntity<String> handleAccess(QuizAccessException ex) {
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(ex.getMessage());
    }
}
