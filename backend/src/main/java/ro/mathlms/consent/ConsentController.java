package ro.mathlms.consent;

import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import ro.mathlms.consent.ConsentDtos.AiChoice;
import ro.mathlms.consent.ConsentDtos.AskParentRequest;
import ro.mathlms.consent.ConsentDtos.MyConsentDto;

/**
 * The student's own agreement: the page that asks for it, and "Contul meu". The only pages of a student the app is
 * still closed to ({@code JwtCookieAuthFilter} gives them CONSENT_NEEDED in place of their role).
 */
@RestController
@RequestMapping("/api/consent")
@PreAuthorize("hasRole('STUDENT') or hasAuthority('CONSENT_NEEDED')")
public class ConsentController {

    private final ConsentService service;

    public ConsentController(ConsentService service) {
        this.service = service;
    }

    @GetMapping
    public MyConsentDto mine(Authentication auth) {
        return service.mine(auth.getName());
    }

    /** "Am 16 ani sau mai mult": they agree for themselves. */
    @PostMapping("/own")
    public ResponseEntity<Void> agreeOwn(@RequestBody AiChoice request, Authentication auth) {
        service.agreeOwn(auth.getName(), request.ai());
        return ResponseEntity.noContent().build();
    }

    /** Under 16: sends the request to a parent (again, or to another address). */
    @PostMapping("/parent-request")
    public ResponseEntity<Void> askParent(@Valid @RequestBody AskParentRequest request, Authentication auth) {
        service.askParent(auth.getName(), request.parentEmail());
        return ResponseEntity.noContent().build();
    }

    @PutMapping("/ai")
    public ResponseEntity<Void> changeAi(@RequestBody AiChoice request, Authentication auth) {
        service.changeAi(auth.getName(), request.ai());
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping
    public ResponseEntity<Void> withdraw(Authentication auth) {
        service.withdrawOwn(auth.getName());
        return ResponseEntity.noContent().build();
    }
}
