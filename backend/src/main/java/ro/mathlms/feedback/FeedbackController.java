package ro.mathlms.feedback;

import jakarta.validation.Valid;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import ro.mathlms.feedback.FeedbackDtos.FeedbackDto;
import ro.mathlms.feedback.FeedbackDtos.FeedbackStatusRequest;
import ro.mathlms.feedback.FeedbackDtos.SendFeedbackRequest;

import java.util.List;

@RestController
public class FeedbackController {

    private final FeedbackService service;

    public FeedbackController(FeedbackService service) {
        this.service = service;
    }

    /** Every open account. Not a student's without an agreement: nothing they write may be kept yet (V127). */
    @PostMapping("/api/feedback")
    @PreAuthorize("hasAuthority('STATUS_ACTIVE')")
    @ResponseStatus(HttpStatus.CREATED)
    public void send(@Valid @RequestBody SendFeedbackRequest request, Authentication auth,
                     @RequestHeader(value = HttpHeaders.USER_AGENT, required = false) String userAgent) {
        service.send(auth.getName(), request.message(), request.page(), userAgent);
    }

    @GetMapping("/api/admin/feedback")
    @PreAuthorize("hasRole('ADMIN')")
    public List<FeedbackDto> list(@RequestParam(required = false) Feedback.Status status) {
        return service.list(status);
    }

    @PatchMapping("/api/admin/feedback/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public FeedbackDto mark(@PathVariable Long id, @Valid @RequestBody FeedbackStatusRequest request) {
        return service.mark(id, request.status());
    }
}
