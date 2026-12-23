package ro.mathlms.dailyproblem;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import ro.mathlms.dailyproblem.DailyProblemDtos.DailyProblemDto;
import ro.mathlms.mistakes.MistakeDtos.SelfGrade;
import ro.mathlms.storage.StoredImage;

import java.time.Duration;

/** „Problema zilei”, the last step of the daily review: the student's own. */
@RestController
public class DailyProblemController {

    /** Every step of the barem (CORRECT), some of them, or none. */
    public record ResultRequest(@NotNull SelfGrade result) {
    }

    private final DailyProblemService service;

    public DailyProblemController(DailyProblemService service) {
        this.service = service;
    }

    @GetMapping("/api/quiz/daily-problem")
    @PreAuthorize("hasRole('STUDENT')")
    public DailyProblemDto today(Authentication auth) {
        return service.today(auth.getName());
    }

    @PostMapping("/api/quiz/daily-problem/{id}/result")
    @PreAuthorize("hasRole('STUDENT')")
    public ResponseEntity<Void> finish(@PathVariable Long id, @Valid @RequestBody ResultRequest request,
                                       Authentication auth) {
        service.finish(auth.getName(), id, request.result());
        return ResponseEntity.noContent().build();
    }

    /** The address carries a version (?v=), as a question's picture does, so the browser may keep it for a while. */
    @GetMapping("/api/quiz/daily-problem/{id}/image")
    @PreAuthorize("hasRole('STUDENT')")
    public ResponseEntity<Resource> image(@PathVariable Long id, Authentication auth) {
        Resource file = service.image(auth.getName(), id);
        return StoredImage.ok(file).cacheControl(CacheControl.maxAge(Duration.ofDays(1)).cachePrivate()).body(file);
    }
}
