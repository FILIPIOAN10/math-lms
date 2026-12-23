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

/**
 * The refusals any controller may throw, in one place: every {@link DomainException} answers its own status with its
 * sentence as text - the screens show it as is - so this advice knows no module. The few framework exceptions the whole
 * app answers the same way are here too.
 *
 * <p>Elsewhere on purpose: auth/ApiExceptionHandler (fixed bodies, the failed-login metric); the per-controller
 * IllegalArgumentException advices (EnChapterExceptionHandler, StudyPlanExceptionHandler) and the few controllers that
 * answer their own exceptions. What each exception becomes is pinned by ExceptionMappingCharacterizationTest.
 */
@RestControllerAdvice
public class DomainExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(DomainExceptionHandler.class);

    @ExceptionHandler(DomainException.class)
    public ResponseEntity<String> refusal(DomainException ex) {
        ResponseEntity.BodyBuilder response = ResponseEntity.status(ex.status());
        ex.headers().forEach((name, value) -> response.header(name, value));
        return response.body(ex.body());
    }

    /** Two admins edited the same exercise; the second save lost the race. */
    @ExceptionHandler(ObjectOptimisticLockingFailureException.class)
    public ResponseEntity<String> optimisticLock(ObjectOptimisticLockingFailureException ex) {
        return ResponseEntity.status(HttpStatus.CONFLICT)
                .body("Altcineva a făcut o schimbare între timp. Reîncarcă pagina și încearcă din nou.");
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
}
