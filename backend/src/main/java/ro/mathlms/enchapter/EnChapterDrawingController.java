package ro.mathlms.enchapter;

import jakarta.validation.constraints.NotNull;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import ro.mathlms.enchapter.EnChapterDrawingService.ChapterDrawingsDto;
import ro.mathlms.enchapter.EnChapterDrawingService.DrawingDto;
import ro.mathlms.user.UserRepository;

import java.util.List;

/**
 * The teacher approves or rejects the lessons' drawings (V126). The pictures themselves come from
 * {@code /api/en-chapters/{id}/drawings/{drawingId}} and {@code .../photos/{photoId}}.
 */
@RestController
@Validated
@PreAuthorize("hasRole('ADMIN')")
public class EnChapterDrawingController {

    public record DecisionRequest(@NotNull Boolean approved) {
    }

    private final EnChapterDrawingService service;
    private final UserRepository userRepository;

    public EnChapterDrawingController(EnChapterDrawingService service, UserRepository userRepository) {
        this.service = service;
        this.userRepository = userRepository;
    }

    @GetMapping("/api/admin/en-chapters/drawings")
    public List<ChapterDrawingsDto> chapters() {
        return service.chapters();
    }

    @PutMapping("/api/admin/en-chapters/{id}/drawings/{drawingId}")
    public DrawingDto decide(@PathVariable Long id, @PathVariable Long drawingId,
                             @RequestBody @Validated DecisionRequest request, Authentication auth) {
        Long teacherId = userRepository.findByEmail(auth.getName()).map(u -> u.getId()).orElse(null);
        return service.decide(id, drawingId, request.approved(), teacherId);
    }
}
