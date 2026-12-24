package ro.mathlms.consent;

import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import ro.mathlms.aigrading.AiGradingProperties;
import ro.mathlms.consent.ConsentDtos.LinkAnswerRequest;
import ro.mathlms.consent.ConsentDtos.LinkRequest;
import ro.mathlms.consent.ConsentDtos.ParentRequestDto;
import ro.mathlms.consent.ConsentDtos.PrivacyDto;
import ro.mathlms.tutor.TutorProperties;

/** What needs no account: the privacy page, and the parent's answer from the email (the link's code is the key). */
@RestController
@RequestMapping("/api/public")
public class PublicConsentController {

    private final ConsentService service;
    private final PrivacyProperties privacy;
    private final TutorProperties tutor;
    private final AiGradingProperties aiGrading;

    public PublicConsentController(ConsentService service, PrivacyProperties privacy, TutorProperties tutor,
                                   AiGradingProperties aiGrading) {
        this.service = service;
        this.privacy = privacy;
        this.tutor = tutor;
        this.aiGrading = aiGrading;
    }

    @GetMapping("/privacy")
    public PrivacyDto privacy() {
        return new PrivacyDto(privacy.operator(), privacy.contact(), PrivacyProperties.NOTICE_VERSION,
                tutor.enabled() && tutor.studentEnabled(), aiGrading.enabled());
    }

    /** POST, so the code stays out of the server's access logs (in the email it comes after a "#"). */
    @PostMapping("/consent/view")
    public ParentRequestDto view(@Valid @RequestBody LinkRequest request) {
        return service.byLink(request.code());
    }

    @PostMapping("/consent/answer")
    public ParentRequestDto answer(@Valid @RequestBody LinkAnswerRequest request) {
        return service.answerByLink(request);
    }
}
