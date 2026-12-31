package ro.mathlms.enchapter;

import jakarta.validation.Valid;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import ro.mathlms.enchapter.LessonChecks.ChecksRequest;
import ro.mathlms.enchapter.LessonChecks.LessonCheckDto;

import java.util.List;

/** The questions under a lesson: read by everyone who reads the chapter, written with the rest of it by the ADMIN. */
@RestController
public class LessonCheckController {

    private final LessonChecks checks;

    public LessonCheckController(LessonChecks checks) {
        this.checks = checks;
    }

    @GetMapping("/api/en-chapters/{id}/checks")
    public List<LessonCheckDto> checks(@PathVariable Long id) {
        return checks.of(id);
    }

    @PutMapping("/api/admin/en-chapters/{id}/checks")
    @PreAuthorize("hasRole('ADMIN')")
    public List<LessonCheckDto> save(@PathVariable Long id, @Valid @RequestBody ChecksRequest request) {
        return checks.replace(id, request.checks());
    }
}
