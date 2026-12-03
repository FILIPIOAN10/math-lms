package ro.mathlms.mistakes;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

@RestControllerAdvice
public class MistakeExceptionHandler {

    @ExceptionHandler(MistakeNotebookException.class)
    public ResponseEntity<String> handleConflict(MistakeNotebookException ex) {
        return ResponseEntity.status(HttpStatus.CONFLICT).body(ex.getMessage());
    }
}
