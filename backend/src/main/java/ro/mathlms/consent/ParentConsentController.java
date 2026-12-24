package ro.mathlms.consent;

import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import ro.mathlms.consent.ConsentDtos.ChildConsentDto;
import ro.mathlms.consent.ConsentDtos.ParentAnswer;

import java.util.List;

/** The agreement for a child, from the account of the parent linked to them. */
@RestController
@PreAuthorize("hasRole('PARENT')")
public class ParentConsentController {

    private final ConsentService service;

    public ParentConsentController(ConsentService service) {
        this.service = service;
    }

    @GetMapping("/api/parent/consents")
    public List<ChildConsentDto> children(Authentication auth) {
        return service.children(auth.getName());
    }

    @PostMapping("/api/parent/children/{studentId}/consent")
    public ResponseEntity<Void> answer(@PathVariable Long studentId, @Valid @RequestBody ParentAnswer request,
                                       Authentication auth) {
        service.answerByAccount(auth.getName(), studentId, request);
        return ResponseEntity.noContent().build();
    }
}
