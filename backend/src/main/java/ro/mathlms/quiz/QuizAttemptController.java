package ro.mathlms.quiz;

import jakarta.validation.Valid;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import ro.mathlms.idempotency.IdempotencyService;
import ro.mathlms.quiz.StudentQuizDtos.AnswerFeedbackDto;
import ro.mathlms.quiz.StudentQuizDtos.AttemptResultDto;
import ro.mathlms.quiz.StudentQuizDtos.AttemptResultViewDto;
import ro.mathlms.quiz.StudentQuizDtos.HintDto;
import ro.mathlms.quiz.StudentQuizDtos.MyAttemptDto;
import ro.mathlms.quiz.StudentQuizDtos.PhotosDto;
import ro.mathlms.quiz.StudentQuizDtos.OfferedQuizDto;
import ro.mathlms.quiz.StudentQuizDtos.ProgressPointDto;
import ro.mathlms.quiz.StudentQuizDtos.QuizPreviewDto;
import ro.mathlms.quiz.StudentQuizDtos.StartedAttemptDto;
import ro.mathlms.storage.StoredImage;

import java.util.List;
import java.util.Optional;

/**
 * The student quiz-taking API, under {@code /api/quiz/...}. Access needs an active account
 * (STATUS_ACTIVE, enforced in {@code SecurityConfig}) and the STUDENT role. The current student
 * is taken from the authenticated principal (their email) — never from the request body.
 */
@RestController
@PreAuthorize("hasRole('STUDENT')")
public class QuizAttemptController {

    private final QuizAttemptService service;
    private final IdempotencyService idempotency;

    public QuizAttemptController(QuizAttemptService service, IdempotencyService idempotency) {
        this.service = service;
        this.idempotency = idempotency;
    }

    /** What an Idempotency-Key on a submit stands for: this attempt, handed in by this account. */
    record SubmitRequest(Long attemptId, String student) {
    }

    @GetMapping("/api/quiz/quizzes")
    public List<OfferedQuizDto> list(Authentication auth) {
        return service.listOffered(auth.getName());
    }

    /** What the student sees before pressing "Începe": item count, total points, time limit. Starts nothing. */
    @GetMapping("/api/quiz/quizzes/{quizId}")
    public QuizPreviewDto preview(@PathVariable Long quizId, Authentication auth) {
        return service.getPreview(quizId, auth.getName());
    }

    /** {@code ?mode=PRACTICE} starts a practice (immediate feedback, no grade); the default is the graded test. */
    @PostMapping("/api/quiz/quizzes/{quizId}/attempts")
    public StartedAttemptDto start(@PathVariable Long quizId,
                                   @RequestParam(defaultValue = "TEST") AttemptMode mode, Authentication auth) {
        return service.startAttempt(quizId, auth.getName(), mode);
    }

    /** The student's own progress chart data: graded attempts over time. */
    @GetMapping("/api/quiz/progress")
    public List<ProgressPointDto> progress(Authentication auth) {
        return service.getProgress(auth.getName());
    }

    @GetMapping("/api/quiz/attempts")
    public List<MyAttemptDto> myAttempts(Authentication auth) {
        return service.listMyAttempts(auth.getName());
    }

    @PutMapping("/api/quiz/attempts/{attemptId}/responses/{itemId}")
    public ResponseEntity<AnswerFeedbackDto> answer(@PathVariable Long attemptId, @PathVariable Long itemId,
                                                    @Valid @RequestBody AnswerRequest request, Authentication auth) {
        if (request.partValues() != null) { // the results typed for an open problem's requirements: never any feedback
            service.savePartAnswers(attemptId, itemId, request.partValues(), request.clientId(), request.clientSeq(),
                    auth.getName());
            return ResponseEntity.noContent().build();
        }
        if (request.optionId() == null) {
            return feedbackOrNoContent(service.saveNumericResponse(attemptId, itemId, request.value(), request.clientId(),
                    request.clientSeq(), auth.getName()));
        }
        return feedbackOrNoContent(service.saveResponse(attemptId, itemId, request.optionId(), request.clientId(),
                request.clientSeq(), request.confidence(), auth.getName()));
    }

    /**
     * S2: adds one page (up to 5) to an OPEN answer, or puts it in the place of the page {@code replaces} (a photo taken
     * again); returns the answer's photo ids (+ the barem in a practice).
     */
    @PostMapping("/api/quiz/attempts/{attemptId}/responses/{itemId}/photo")
    public PhotosDto uploadPhoto(@PathVariable Long attemptId, @PathVariable Long itemId,
                                 @RequestParam("file") MultipartFile file,
                                 @RequestParam(required = false) Long replaces, Authentication auth) {
        return service.uploadOpenPhoto(attemptId, itemId, file, replaces, auth.getName());
    }

    /** S2: takes one page off the answer while the attempt is open; returns the photo ids left. */
    @DeleteMapping("/api/quiz/attempts/{attemptId}/responses/{itemId}/photos/{photoId}")
    public PhotosDto deletePhoto(@PathVariable Long attemptId, @PathVariable Long itemId, @PathVariable Long photoId,
                                 Authentication auth) {
        return service.deleteOpenPhoto(attemptId, itemId, photoId, auth.getName());
    }

    /** One page of the student's own answer to an OPEN item. Never cached (it is a minor's photographed work). */
    @GetMapping("/api/quiz/attempts/{attemptId}/responses/{itemId}/photos/{photoId}")
    public ResponseEntity<Resource> ownPhoto(@PathVariable Long attemptId, @PathVariable Long itemId,
                                             @PathVariable Long photoId, Authentication auth) {
        Resource file = service.getOwnPhoto(attemptId, itemId, photoId, auth.getName());
        return StoredImage.ok(file)
                .cacheControl(CacheControl.noStore())
                .body(file);
    }

    /** 200 + feedback in a practice, 204 (nothing revealed) in a graded test. */
    private static ResponseEntity<AnswerFeedbackDto> feedbackOrNoContent(Optional<AnswerFeedbackDto> feedback) {
        return feedback.map(ResponseEntity::ok).orElseGet(() -> ResponseEntity.noContent().build());
    }

    /** Reveals hint {@code number} (1-based) of an item - practice only, in order; idempotent per number. */
    @PutMapping("/api/quiz/attempts/{attemptId}/items/{itemId}/hints/{number}")
    public HintDto hint(@PathVariable Long attemptId, @PathVariable Long itemId, @PathVariable int number,
                        Authentication auth) {
        return service.revealHint(attemptId, itemId, number, auth.getName());
    }

    /**
     * Hands the attempt in. With an {@code Idempotency-Key} (the browser sends one per hand-in and reuses it on a
     * retry), a repeat after a dropped connection replays the first result instead of answering "already handed in";
     * the same key from another account is refused (422), never replayed.
     */
    /** 3.4: the student left the running test; counted where the teacher asked for it, a no-op otherwise. */
    @PostMapping("/api/quiz/attempts/{attemptId}/focus-lost")
    public ResponseEntity<Void> focusLost(@PathVariable Long attemptId, Authentication auth) {
        service.focusLost(attemptId, auth.getName());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/api/quiz/attempts/{attemptId}/submit")
    public AttemptResultDto submit(@PathVariable Long attemptId,
                                   @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
                                   Authentication auth) {
        return idempotency.runIdempotent(idempotencyKey, "submit-attempt", new SubmitRequest(attemptId, auth.getName()),
                AttemptResultDto.class, () -> ResponseEntity.ok(service.submit(attemptId, auth.getName()))).getBody();
    }

    @GetMapping("/api/quiz/attempts/{attemptId}/result")
    public AttemptResultViewDto result(@PathVariable Long attemptId, Authentication auth) {
        return service.getResult(attemptId, auth.getName());
    }

    /** S3: the student has opened the result - it stops being "Nou". Idempotent; 204. */
    @PutMapping("/api/quiz/attempts/{attemptId}/result-seen")
    public ResponseEntity<Void> resultSeen(@PathVariable Long attemptId, Authentication auth) {
        service.markResultSeen(attemptId, auth.getName());
        return ResponseEntity.noContent().build();
    }
}
