package ro.mathlms.corrections;

import jakarta.validation.Valid;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import ro.mathlms.corrections.CorrectionDtos.CorrectionRequest;
import ro.mathlms.corrections.CorrectionDtos.CorrectionResultDto;
import ro.mathlms.corrections.CorrectionDtos.CorrectionsDto;

/** „Corectează-ți greșelile", from the student's own result. */
@RestController
@PreAuthorize("hasRole('STUDENT')")
public class CorrectionController {

    private final CorrectionService service;

    public CorrectionController(CorrectionService service) {
        this.service = service;
    }

    @GetMapping("/api/quiz/attempts/{attemptId}/corrections")
    public CorrectionsDto open(@PathVariable Long attemptId, Authentication auth) {
        return service.open(attemptId, auth.getName());
    }

    @PostMapping("/api/quiz/attempts/{attemptId}/corrections/{itemId}")
    public CorrectionResultDto correct(@PathVariable Long attemptId, @PathVariable Long itemId,
                                       @Valid @RequestBody CorrectionRequest request, Authentication auth) {
        return service.correct(attemptId, itemId, request, auth.getName());
    }
}
