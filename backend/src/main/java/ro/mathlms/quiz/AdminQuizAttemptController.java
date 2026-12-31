package ro.mathlms.quiz;

import jakarta.validation.Valid;
import org.springframework.core.io.Resource;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import ro.mathlms.quiz.AdminAttemptDtos.AdminAttemptDetailDto;
import ro.mathlms.quiz.AdminAttemptDtos.AdminAttemptSummaryDto;
import ro.mathlms.teaching.TeacherScope;
import ro.mathlms.storage.StoredImage;

import java.util.List;

/**
 * Teacher-side grading of quiz attempts, under {@code /api/admin/quiz/attempts/...} (ADMIN — the
 * teacher role in this system). Serves the uploaded rezolvare photo, awards manual points on OPEN
 * items, and finalises the attempt once every open item is scored.
 */
@RestController
@RequestMapping("/api/admin/quiz/attempts")
@PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
public class AdminQuizAttemptController {

    private final QuizAttemptService service;
    private final AttemptGradingService grading;
    private final TeacherScope scope;

    public AdminQuizAttemptController(QuizAttemptService service, AttemptGradingService grading, TeacherScope scope) {
        this.service = service;
        this.grading = grading;
        this.scope = scope;
    }

    /** Empty or missing {@code lines} wipe the photo clean; {@link PhotoInk} checks the rest. */
    public record PhotoInkRequest(List<PhotoInk.Line> lines) {
    }

    /** The grading queue. Defaults to SUBMITTED (waiting for the teacher); ?status=GRADED shows history. */
    @GetMapping
    public List<AdminAttemptSummaryDto> list(
            @RequestParam(defaultValue = "SUBMITTED") QuizAttemptStatus status,
            @RequestParam(required = false) Long before,
            @RequestParam(required = false) Integer limit) {
        if (status == QuizAttemptStatus.GRADED) {
            // Only grows: paged newest first, the teacher's own tests filtered in the query (pages stay full).
            return grading.listGradedPage(scope.restricted() ? scope.currentUserId() : null, before,
                    limit == null ? AttemptGradingService.GRADED_PAGE : limit);
        }
        return scope.keepOwnedQuizzes(grading.listForGrading(status), AdminAttemptSummaryDto::quizId);
    }

    @GetMapping("/{attemptId}")
    public AdminAttemptDetailDto detail(@PathVariable Long attemptId) {
        scope.requireAttempt(attemptId);
        return grading.getAttemptForGrading(attemptId);
    }

    /** S2: one page of a student's answer to an OPEN item, by its id (the attempt detail lists them). */
    @GetMapping("/{attemptId}/responses/{itemId}/photos/{photoId}")
    public ResponseEntity<Resource> getPhoto(@PathVariable Long attemptId, @PathVariable Long itemId,
                                             @PathVariable Long photoId) {
        scope.requireAttempt(attemptId);
        Resource file = service.getOpenPhotoResource(attemptId, itemId, photoId);
        return StoredImage.ok(file).body(file);
    }

    @PutMapping("/{attemptId}/responses/{itemId}/grade")
    public ResponseEntity<Void> gradeItem(@PathVariable Long attemptId, @PathVariable Long itemId,
                                          @Valid @RequestBody GradeRequestDto request) {
        scope.requireAttempt(attemptId);
        if (request.parts() != null && !request.parts().isEmpty()) {
            java.util.Map<Long, Integer> parts = new java.util.HashMap<>();
            request.parts().forEach(p -> parts.put(p.partId(), p.points()));
            grading.gradeOpenResponseParts(attemptId, itemId, parts, request.comment());
        } else {
            if (request.points() == null) {
                throw new InvalidQuizException("Punctajul este obligatoriu");
            }
            grading.gradeOpenResponse(attemptId, itemId, request.points(), request.comment());
        }
        return ResponseEntity.noContent().build();
    }

    /** What the teacher wrote on one photo: the whole set of lines each time, so sending it twice changes nothing. */
    @PutMapping("/{attemptId}/responses/{itemId}/photos/{photoId}/ink")
    public ResponseEntity<Void> writeOnPhoto(@PathVariable Long attemptId, @PathVariable Long itemId,
                                             @PathVariable Long photoId, @RequestBody PhotoInkRequest request) {
        scope.requireAttempt(attemptId);
        grading.annotatePhoto(attemptId, itemId, photoId, request.lines());
        return ResponseEntity.noContent().build();
    }

    /** The teacher's comment on the whole paper (while grading, or after); a blank one removes it. */
    @PutMapping("/{attemptId}/comment")
    public ResponseEntity<Void> comment(@PathVariable Long attemptId,
                                        @Valid @RequestBody AttemptCommentRequest request) {
        scope.requireAttempt(attemptId);
        grading.commentOnAttempt(attemptId, request.comment());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{attemptId}/mark-graded")
    public ResponseEntity<Void> finalizeGrading(@PathVariable Long attemptId) {
        scope.requireAttempt(attemptId);
        grading.finalizeGrading(attemptId);
        return ResponseEntity.noContent().build();
    }

    /** Takes a final grade back so it can be corrected; the journal keeps it. */
    @PostMapping("/{attemptId}/reopen")
    public ResponseEntity<Void> reopen(@PathVariable Long attemptId) {
        scope.requireAttempt(attemptId);
        grading.reopenGrading(attemptId);
        return ResponseEntity.noContent().build();
    }
}
