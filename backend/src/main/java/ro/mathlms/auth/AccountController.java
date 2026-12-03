package ro.mathlms.auth;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * "Contul meu", under {@code /api/me/...}: any approved account (STATUS_ACTIVE, in {@code SecurityConfig}), always the
 * caller's own - the account comes from the principal, never from the request. The data export and erasure live in
 * {@code GdprController}; the device sessions in {@code AuthController}.
 */
@RestController
@RequestMapping("/api/me")
public class AccountController {

    private final AccountService accountService;
    private final RefreshTokenService refreshTokenService;

    public AccountController(AccountService accountService, RefreshTokenService refreshTokenService) {
        this.accountService = accountService;
        this.refreshTokenService = refreshTokenService;
    }

    @GetMapping("/account")
    public AccountDto account(Authentication auth) {
        return accountService.account(auth.getName());
    }

    /** The guided tour was finished or skipped (204). */
    @PostMapping("/tour/complete")
    public ResponseEntity<Void> completeTour(Authentication auth) {
        accountService.completeTour(auth.getName());
        return ResponseEntity.noContent().build();
    }

    /** "Arată din nou turul": it starts again at the next page (204). */
    @PostMapping("/tour/reset")
    public ResponseEntity<Void> resetTour(Authentication auth) {
        accountService.resetTour(auth.getName());
        return ResponseEntity.noContent().build();
    }

    /** "Ascunde" on "Primii pași" (204). */
    @PostMapping("/checklist/hide")
    public ResponseEntity<Void> hideChecklist(Authentication auth) {
        accountService.hideChecklist(auth.getName());
        return ResponseEntity.noContent().build();
    }

    /** The account's notification choices; a body without {@code weeklyDigestEnabled} is a 400. */
    public record PreferencesRequest(@NotNull Boolean weeklyDigestEnabled) {
    }

    @PutMapping("/preferences")
    public ResponseEntity<Void> preferences(@Valid @RequestBody PreferencesRequest request, Authentication auth) {
        accountService.setWeeklyDigest(auth.getName(), request.weeklyDigestEnabled());
        return ResponseEntity.noContent().build();
    }

    /** 204 on success; a wrong current password is a 400 with the reason (a 401 would make the SPA refresh and replay). */
    @PostMapping("/password")
    public ResponseEntity<Void> changePassword(@Valid @RequestBody ChangePasswordRequest request,
                                               Authentication auth, HttpServletRequest http) {
        accountService.changePassword(auth.getName(), request.currentPassword(), request.newPassword(),
                refreshTokenService.readRefreshCookie(http));
        return ResponseEntity.noContent().build();
    }
}
