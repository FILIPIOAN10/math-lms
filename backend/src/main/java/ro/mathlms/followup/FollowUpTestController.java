package ro.mathlms.followup;

import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import ro.mathlms.followup.FollowUpDtos.ComparisonDto;
import ro.mathlms.followup.FollowUpDtos.CreateRequest;
import ro.mathlms.followup.FollowUpDtos.CreatedDto;
import ro.mathlms.followup.FollowUpDtos.ProposalDto;
import ro.mathlms.teaching.TeacherScope;

/**
 * „Test asemănător” from a graded paper: what could replace each lost question, the test made of the picks, and then
 * the two papers side by side.
 */
@RestController
@RequestMapping("/api/admin/quiz/attempts/{attemptId}/follow-up")
@PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
public class FollowUpTestController {

    private final FollowUpTestService service;
    private final FollowUpComparisonService comparisonService;
    private final TeacherScope scope;

    public FollowUpTestController(FollowUpTestService service, FollowUpComparisonService comparisonService,
                                  TeacherScope scope) {
        this.service = service;
        this.comparisonService = comparisonService;
        this.scope = scope;
    }

    @GetMapping
    public ProposalDto propose(@PathVariable Long attemptId) {
        scope.requireAttempt(attemptId);
        return service.propose(attemptId);
    }

    @PostMapping
    public ResponseEntity<CreatedDto> create(@PathVariable Long attemptId, @Valid @RequestBody CreateRequest request) {
        scope.requireAttempt(attemptId);
        return ResponseEntity.status(HttpStatus.CREATED).body(service.create(attemptId, request));
    }

    /** Did it stick: this paper next to the one it follows up, and the tests made from it. */
    @GetMapping("/comparison")
    public ComparisonDto comparison(@PathVariable Long attemptId) {
        scope.requireAttempt(attemptId);
        return comparisonService.compare(attemptId);
    }
}
