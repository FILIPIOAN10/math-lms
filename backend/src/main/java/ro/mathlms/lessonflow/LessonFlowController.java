package ro.mathlms.lessonflow;

import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import ro.mathlms.lessonflow.LessonFlowService.LessonRunDto;

/** „Scrie lecția cu AI" on a chapter's page, for who approves the lessons. */
@RestController
@RequestMapping("/api/admin/en-chapters/{id}/lesson-run")
@PreAuthorize("hasRole('ADMIN')")
public class LessonFlowController {

    public record ChangesRequest(String remarks) {
    }

    private final LessonFlowService service;

    public LessonFlowController(LessonFlowService service) {
        this.service = service;
    }

    @GetMapping
    public LessonRunDto run(@PathVariable Long id) {
        return service.run(id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.ACCEPTED)
    public void start(@PathVariable Long id) {
        service.start(id);
    }

    @PostMapping("/changes")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public void askForChanges(@PathVariable Long id, @RequestBody ChangesRequest request) {
        service.askForChanges(id, request.remarks());
    }

    @PostMapping("/continue")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public void goOn(@PathVariable Long id) {
        service.goOn(id);
    }
}
