package ro.mathlms.auth;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import ro.mathlms.user.ConsentPolicy;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;
import ro.mathlms.audit.AuditAction;
import ro.mathlms.audit.SecurityAuditLog;

import java.util.List;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final UserRepository userRepository;
    private final RegistrationService registrationService;
    private final EmailService emailService;
    private final VerificationTokenService verificationTokenService;
    private final LoginService loginService;
    private final JwtCookieFactory jwtCookieFactory;
    private final PasswordResetService passwordResetService;
    private final RefreshTokenService refreshTokenService;
    private final TwoFactorService twoFactor;
    private final MfaChallenges mfaChallenges;
    private final SecurityAuditLog securityAuditLog;
    private final LoginAccountRateLimiter loginAccountRateLimiter;
    private final ConsentPolicy consentPolicy;

    @Autowired
    public AuthController(UserRepository userRepository,
                          RegistrationService registrationService,
                          EmailService emailService,
                          VerificationTokenService verificationTokenService,
                          LoginService loginService,
                          JwtCookieFactory jwtCookieFactory,
                          PasswordResetService passwordResetService,
                          RefreshTokenService refreshTokenService,
                          TwoFactorService twoFactor,
                          MfaChallenges mfaChallenges,
                          SecurityAuditLog securityAuditLog,
                          LoginAccountRateLimiter loginAccountRateLimiter,
                          ConsentPolicy consentPolicy) {
        this.userRepository = userRepository;
        this.registrationService = registrationService;
        this.emailService = emailService;
        this.verificationTokenService = verificationTokenService;
        this.loginService = loginService;
        this.jwtCookieFactory = jwtCookieFactory;
        this.passwordResetService = passwordResetService;
        this.refreshTokenService = refreshTokenService;
        this.twoFactor = twoFactor;
        this.mfaChallenges = mfaChallenges;
        this.securityAuditLog = securityAuditLog;
        this.loginAccountRateLimiter = loginAccountRateLimiter;
        this.consentPolicy = consentPolicy;
    }

    private UserDto describe(User user) {
        return UserDto.from(user, twoFactor.mustEnrol(user), consentPolicy.stops(user));
    }

    /** The second step of a sign-in: an authenticator code (or a recovery code). */
    public record TwoFactorCodeRequest(@jakarta.validation.constraints.NotBlank String code) {
    }

    @GetMapping("/me")
    public ResponseEntity<UserDto> me(Authentication authentication) {
        if (authentication == null) {
            return ResponseEntity.status(401).build();
        }
        return userRepository.findByEmail(authentication.getName())
                .map(this::describe)
                .map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.status(401).build());
    }

    /**
     * Registers a local account and emails a verification link. The role comes from
     * the invite link (minted by an admin), never from client input.
     */
    @PostMapping("/register")
    public ResponseEntity<Void> register(@Valid @RequestBody RegisterRequest request) {
        User user = registrationService.registerWithInvite(
                request.email(), request.fullName(), request.password(), request.inviteToken());
        String token = verificationTokenService.generate(user.getEmail(), TokenPurpose.VERIFY_EMAIL);
        emailService.sendVerificationEmail(user.getEmail(), token);
        return ResponseEntity.status(HttpStatus.CREATED).build();
    }

    /** Authenticates a local account and issues the JWT cookie. */
    @PostMapping("/login")
    public ResponseEntity<UserDto> login(@Valid @RequestBody LoginRequest request,
                                         HttpServletRequest http, HttpServletResponse response) {
        // Before the password is looked at: fail-closed (503) when Redis is down, 429 after too many wrong passwords.
        loginAccountRateLimiter.requireNotBlocked(request.email(), http);

        User user;
        try {
            user = loginService.authenticate(request.email(), request.password());
        } catch (BadCredentialsException e) {
            loginAccountRateLimiter.recordFailure(request.email(), http);
            securityAuditLog.recordForEmail(AuditAction.LOGIN_FAILED, request.email(), "Date de conectare respinse");
            throw e;
        } catch (AccountNotActiveException e) {
            securityAuditLog.recordForEmail(AuditAction.LOGIN_FAILED, request.email(), "Conectare refuzată: cont neactiv");
            throw e;
        }
        loginAccountRateLimiter.recordSuccess(request.email());
        if (user.isTwoFactorEnabled()) {
            // F8: the password was right, but no session yet - 202 = "now the code from the app".
            response.addHeader(HttpHeaders.SET_COOKIE, mfaChallenges.start(user).toString());
            securityAuditLog.record(AuditAction.LOGIN_CHALLENGE_STARTED, user.getId(), "Parola acceptată; se cere 2FA");
            return ResponseEntity.accepted().build();
        }
        issueSession(user, response);
        securityAuditLog.record(AuditAction.LOGIN_SUCCEEDED, user.getId(), "Conectare cu parolă");
        return ResponseEntity.ok(describe(user));
    }

    /**
     * F8: finishes a sign-in that is waiting for its second step (after the password or Google). 401 when there is
     * none (expired, too many tries: sign in again); 400 for a wrong code.
     */
    @PostMapping("/2fa/verify")
    public ResponseEntity<?> verifyTwoFactor(@Valid @RequestBody TwoFactorCodeRequest request,
                                             HttpServletRequest httpRequest, HttpServletResponse response) {
        User user = mfaChallenges.pending(httpRequest)
                .flatMap(userRepository::findByEmail)
                .filter(u -> !u.isErased())
                .orElse(null);
        if (user == null) {
            response.addHeader(HttpHeaders.SET_COOKIE, mfaChallenges.finish(httpRequest).toString());
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body("Conectarea a expirat sau ai greșit codul de prea multe ori. Conectează-te din nou.");
        }
        if (!twoFactor.verifySignIn(user, request.code())) {
            securityAuditLog.record(AuditAction.TWO_FACTOR_FAILED, user.getId(), "Codul 2FA a fost respins");
            return ResponseEntity.badRequest().body("Codul nu se potrivește.");
        }
        response.addHeader(HttpHeaders.SET_COOKIE, mfaChallenges.finish(httpRequest).toString());
        issueSession(user, response);
        securityAuditLog.record(AuditAction.TWO_FACTOR_SUCCEEDED, user.getId(), "Cod 2FA acceptat");
        securityAuditLog.record(AuditAction.LOGIN_SUCCEEDED, user.getId(), "Conectare cu parolă și 2FA");
        return ResponseEntity.ok(describe(user));
    }

    /**
     * Rotates the refresh-token session and issues a fresh access cookie. Uses only the refresh
     * cookie, so it works when the access token has already expired. An erased account is refused.
     */
    @PostMapping("/refresh")
    public ResponseEntity<UserDto> refresh(HttpServletRequest request, HttpServletResponse response) {
        RefreshTokenService.Rotation rotation =
                refreshTokenService.rotate(refreshTokenService.readRefreshCookie(request));
        User user = userRepository.findByEmail(rotation.email())
                .filter(u -> !u.isErased())
                .orElseThrow(() -> new InvalidRefreshTokenException("Account no longer active"));
        response.addHeader(HttpHeaders.SET_COOKIE, jwtCookieFactory.create(user).toString());
        response.addHeader(HttpHeaders.SET_COOKIE, refreshTokenService.refreshCookie(rotation.token()).toString());
        return ResponseEntity.ok(UserDto.from(user));
    }

    /**
     * The SPA's sign of life while the person works: a session with no refresh and no ping for the idle timeout (60
     * minutes) closes itself. Like {@code /refresh} it runs on the refresh cookie alone (the access cookie may have
     * run out while someone read a long lesson) and it rotates nothing; 401 once the session is gone. The answer
     * names the idle timeout, so the SPA warns and signs out by the server's setting.
     */
    @PostMapping("/activity")
    public SessionActivityResponse activity(HttpServletRequest request) {
        refreshTokenService.touch(refreshTokenService.readRefreshCookie(request));
        return new SessionActivityResponse(refreshTokenService.idleTimeout().toMinutes());
    }

    /** Active login sessions of the current user, for device management. */
    @GetMapping("/sessions")
    public List<DeviceSessionResponse> sessions(Authentication authentication, HttpServletRequest request) {
        return refreshTokenService.listSessions(
                authentication.getName(), refreshTokenService.readRefreshCookie(request));
    }

    /** Revokes one other session (remote logout of a device). */
    @DeleteMapping("/sessions/{sessionId}")
    public ResponseEntity<Void> revokeSession(@PathVariable String sessionId, Authentication authentication) {
        refreshTokenService.revokeSession(authentication.getName(), sessionId);
        return ResponseEntity.noContent().build();
    }

    /** Logs the user out of every device and clears the current cookies. */
    @PostMapping("/logout-all")
    public ResponseEntity<Void> logoutAll(Authentication authentication, HttpServletResponse response) {
        refreshTokenService.revokeAll(authentication.getName());
        clearCookies(response);
        return ResponseEntity.noContent().build();
    }

    /**
     * Confirms the email carried by the token. The answer says what happens next: {@code ACTIVE} (joined through a
     * class/parent link — sign in now) or {@code PENDING_APPROVAL} (the teacher still approves the account).
     */
    @GetMapping("/verify-email")
    public ResponseEntity<VerifyEmailResponse> verifyEmail(@RequestParam String token) {
        String email = verificationTokenService.verify(token, TokenPurpose.VERIFY_EMAIL);
        User user = registrationService.verifyEmail(email);
        return ResponseEntity.ok(new VerifyEmailResponse(user.getStatus()));
    }

    /** Always answers 200 so callers cannot probe which emails have accounts. */
    @PostMapping("/forgot-password")
    public ResponseEntity<Void> forgotPassword(@Valid @RequestBody ForgotPasswordRequest request) {
        passwordResetService.requestReset(request.email());
        return ResponseEntity.ok().build();
    }

    /** Sets a new password using a valid reset token. */
    @PostMapping("/reset-password")
    public ResponseEntity<Void> resetPassword(@Valid @RequestBody ResetPasswordRequest request) {
        passwordResetService.resetPassword(request.token(), request.newPassword());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/logout")
    public ResponseEntity<Void> logout(HttpServletRequest request, HttpServletResponse response) {
        refreshTokenService.revokeByToken(refreshTokenService.readRefreshCookie(request));
        clearCookies(response);
        return ResponseEntity.noContent().build();
    }

    /** Issues the access cookie and opens a rotating refresh-token session. */
    private void issueSession(User user, HttpServletResponse response) {
        response.addHeader(HttpHeaders.SET_COOKIE, jwtCookieFactory.create(user).toString());
        String refreshToken = refreshTokenService.createSession(user.getEmail());
        response.addHeader(HttpHeaders.SET_COOKIE, refreshTokenService.refreshCookie(refreshToken).toString());
    }

    private void clearCookies(HttpServletResponse response) {
        response.addHeader(HttpHeaders.SET_COOKIE, jwtCookieFactory.expired().toString());
        response.addHeader(HttpHeaders.SET_COOKIE, refreshTokenService.cleanRefreshCookie().toString());
    }
}
