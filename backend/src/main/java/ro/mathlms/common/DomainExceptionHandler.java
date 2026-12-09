package ro.mathlms.common;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.server.ResponseStatusException;
import ro.mathlms.assignment.AssignmentConflictException;
import ro.mathlms.assignment.AssignmentNotFoundException;
import ro.mathlms.assignment.InvalidAssignmentException;
import ro.mathlms.content.ClassHasContentsException;
import ro.mathlms.content.ContentInUseException;
import ro.mathlms.content.ContentNotFoundException;
import ro.mathlms.content.DuplicateContentException;
import ro.mathlms.content.SchoolClassController;
import ro.mathlms.formulas.FormulaSheetException;
import ro.mathlms.idempotency.IdempotencyConflictException;
import ro.mathlms.idempotency.IdempotencyKeyReusedException;
import ro.mathlms.ingest.AiImportConflictException;
import ro.mathlms.ingest.ChapterSuggestionException;
import ro.mathlms.invite.InviteNotFoundException;
import ro.mathlms.invite.InviteRejectedException;
import ro.mathlms.invite.InviteUnavailableException;
import ro.mathlms.mistakes.MistakeNotebookException;
import ro.mathlms.parent.ParentAccessException;
import ro.mathlms.quiz.AttemptExpiredException;
import ro.mathlms.quiz.InvalidQuizException;
import ro.mathlms.quiz.QuizAccessException;
import ro.mathlms.quiz.QuizAdminController;
import ro.mathlms.quiz.QuizBeingTakenException;
import ro.mathlms.quiz.QuizHasResultsException;
import ro.mathlms.quiz.QuizInUseException;
import ro.mathlms.quiz.QuizNotFoundException;
import ro.mathlms.recap.InvalidRecapException;
import ro.mathlms.recap.RecapConflictException;
import ro.mathlms.recap.RecapNotFoundException;
import ro.mathlms.review.InvalidReviewException;
import ro.mathlms.simulation.SimulationException;

/**
 * The domain exceptions any controller may throw, in one place: each group is a status, and the body is the
 * exception's own message as text - the screens show it as is. Spring picks the handler whose exception class is the
 * closest, so a subclass listed apart wins over its parent (AttemptExpired 409 over InvalidQuiz 400, the header-carrying
 * 409s over QuizInUse / ContentInUse).
 *
 * <p>Elsewhere on purpose: auth/ApiExceptionHandler (fixed bodies, the failed-login metric); the per-controller
 * IllegalArgumentException advices (EnChapterExceptionHandler, StudyPlanExceptionHandler) and the few controllers that
 * answer their own exceptions. What each exception becomes is pinned by ExceptionMappingCharacterizationTest.
 */
@RestControllerAdvice
public class DomainExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(DomainExceptionHandler.class);

    @ExceptionHandler({QuizNotFoundException.class, ContentNotFoundException.class, AssignmentNotFoundException.class,
            RecapNotFoundException.class, InviteNotFoundException.class})
    public ResponseEntity<String> notFound(RuntimeException ex) {
        return text(HttpStatus.NOT_FOUND, ex);
    }

    @ExceptionHandler({InvalidQuizException.class, InvalidAssignmentException.class, InvalidRecapException.class})
    public ResponseEntity<String> badRequest(RuntimeException ex) {
        return text(HttpStatus.BAD_REQUEST, ex);
    }

    @ExceptionHandler({QuizAccessException.class, ParentAccessException.class})
    public ResponseEntity<String> forbidden(RuntimeException ex) {
        return text(HttpStatus.FORBIDDEN, ex);
    }

    @ExceptionHandler({AttemptExpiredException.class, QuizInUseException.class, ContentInUseException.class,
            DuplicateContentException.class, AssignmentConflictException.class, RecapConflictException.class,
            InviteRejectedException.class, AiImportConflictException.class, MistakeNotebookException.class,
            InvalidReviewException.class, SimulationException.class})
    public ResponseEntity<String> conflict(RuntimeException ex) {
        return text(HttpStatus.CONFLICT, ex);
    }

    /** 410 Gone: the link existed (or looks like one) but nobody new may join through it. */
    @ExceptionHandler(InviteUnavailableException.class)
    public ResponseEntity<String> gone(InviteUnavailableException ex) {
        return text(HttpStatus.GONE, ex);
    }

    @ExceptionHandler(ChapterSuggestionException.class)
    public ResponseEntity<String> unavailable(ChapterSuggestionException ex) {
        return text(HttpStatus.SERVICE_UNAVAILABLE, ex);
    }

    /** A rule of the formula sheet broken (400) or a row that is not the student's (404): the exception says which. */
    @ExceptionHandler(FormulaSheetException.class)
    public ResponseEntity<String> formulaSheet(FormulaSheetException ex) {
        return text(ex.status(), ex);
    }

    // --- 409s that also say how much a forced delete would take, for the confirm dialogs ---

    @ExceptionHandler(ClassHasContentsException.class)
    public ResponseEntity<String> classHasContents(ClassHasContentsException ex) {
        return ResponseEntity.status(HttpStatus.CONFLICT)
                .header(SchoolClassController.BOOKS_HEADER, String.valueOf(ex.books()))
                .header(SchoolClassController.QUIZZES_HEADER, String.valueOf(ex.quizzes()))
                .body(ex.getMessage());
    }

    @ExceptionHandler(QuizHasResultsException.class)
    public ResponseEntity<String> quizHasResults(QuizHasResultsException ex) {
        return ResponseEntity.status(HttpStatus.CONFLICT)
                .header(QuizAdminController.HANDED_IN_HEADER, String.valueOf(ex.handedIn()))
                .body(ex.getMessage());
    }

    /** Students are writing the published test right now. */
    @ExceptionHandler(QuizBeingTakenException.class)
    public ResponseEntity<String> quizBeingTaken(QuizBeingTakenException ex) {
        return ResponseEntity.status(HttpStatus.CONFLICT)
                .header(QuizAdminController.IN_PROGRESS_HEADER, String.valueOf(ex.inProgress()))
                .body(ex.getMessage());
    }

    // --- fixed bodies: the exception's own message is internal ---

    /** A key reused for another request is 422 (it cannot mean two things). */
    @ExceptionHandler(IdempotencyKeyReusedException.class)
    public ResponseEntity<String> idempotencyKeyReused(IdempotencyKeyReusedException ex) {
        return ResponseEntity.status(HttpStatus.UNPROCESSABLE_CONTENT).body("Cererea a fost deja trimisă cu alt conținut.");
    }

    /** One still in flight is 409 (retry soon). */
    @ExceptionHandler(IdempotencyConflictException.class)
    public ResponseEntity<String> idempotencyConflict(IdempotencyConflictException ex) {
        return ResponseEntity.status(HttpStatus.CONFLICT)
                .body("Lucrarea se trimite chiar acum. Reîncearcă peste câteva secunde.");
    }

    /** Two admins edited the same exercise; the second save lost the race. */
    @ExceptionHandler(ObjectOptimisticLockingFailureException.class)
    public ResponseEntity<String> optimisticLock(ObjectOptimisticLockingFailureException ex) {
        return ResponseEntity.status(HttpStatus.CONFLICT)
                .body("This item was changed by someone else. Reload and try again.");
    }

    /** Last resort for a constraint the services do not check up front (deletes are checked before). */
    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity<String> integrity(DataIntegrityViolationException ex) {
        return ResponseEntity.status(HttpStatus.CONFLICT)
                .body("Elementul e încă folosit sau intră în conflict cu unul existent.");
    }

    /**
     * A ResponseStatusException the app throws: its reason is a sentence for the screen („Mesajul nu mai poate fi
     * șters.”), sent as text like every refusal above. Left to Spring it became Spring's JSON error page, which the
     * screens cannot read: they said „Operația a eșuat.” instead. Without a reason the body stays empty (a 404 then reads
     * „Nu am găsit ce cauți”); a 5xx is logged with its cause.
     */
    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<String> responseStatus(ResponseStatusException ex) {
        if (ex.getStatusCode().is5xxServerError()) log.error("Request failed: {}", ex.getReason(), ex);
        ResponseEntity.BodyBuilder response = ResponseEntity.status(ex.getStatusCode()).headers(ex.getHeaders());
        String reason = ex.getReason();
        return reason == null || reason.isBlank() ? response.build() : response.body(reason);
    }

    private static ResponseEntity<String> text(HttpStatus status, RuntimeException ex) {
        return ResponseEntity.status(status).body(ex.getMessage());
    }
}
