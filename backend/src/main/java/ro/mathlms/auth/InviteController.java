package ro.mathlms.auth;

import ro.mathlms.common.FrontendProperties;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Admin-only endpoint that mints role-scoped invite links (a TEACHER may reach {@code /api/admin/**}, so the guard is
 * here). The link points at the frontend register page, which forwards the embedded token back to the API.
 */
@RestController
@PreAuthorize("hasRole('ADMIN')")
@RequestMapping("/api/admin/invites")
public class InviteController {

    private final InviteTokenService inviteTokenService;
    private final String frontendBaseUrl;

    public InviteController(InviteTokenService inviteTokenService,
                            FrontendProperties frontend) {
        this.inviteTokenService = inviteTokenService;
        this.frontendBaseUrl = frontend.baseUrl();
    }

    @PostMapping
    public ResponseEntity<InviteResponse> create(@Valid @RequestBody CreateInviteRequest request) {
        String token = inviteTokenService.generate(request.role());
        String url = frontendBaseUrl + "/register?token=" + token;
        return ResponseEntity.ok(new InviteResponse(request.role(), url));
    }
}
