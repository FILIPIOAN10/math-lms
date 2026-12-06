package ro.mathlms.auth;

import io.jsonwebtoken.JwtException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.core.task.TaskExecutor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;
import ro.mathlms.audit.AuditAction;
import ro.mathlms.audit.SecurityAuditLog;

/**
 * Handles the "forgot password" flow. Requesting a reset never reveals whether
 * an account exists (the controller always answers 200); the reset itself is
 * gated by a short-lived signed token.
 *
 * <p>Note: tokens are stateless (HMAC), so a single token cannot be revoked
 * before it expires — mitigated by the 1h TTL. See VerificationTokenService.
 */
@Service
public class PasswordResetService {

    private static final Logger log = LoggerFactory.getLogger(PasswordResetService.class);

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final VerificationTokenService verificationTokenService;
    private final EmailService emailService;
    private final RefreshTokenService refreshTokenService;
    private final SecurityAuditLog securityAuditLog;
    private final TaskExecutor executor;

    @Autowired
    public PasswordResetService(UserRepository userRepository,
                                PasswordEncoder passwordEncoder,
                                VerificationTokenService verificationTokenService,
                                EmailService emailService,
                                RefreshTokenService refreshTokenService,
                                SecurityAuditLog securityAuditLog,
                                @Qualifier("applicationTaskExecutor") TaskExecutor executor) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.verificationTokenService = verificationTokenService;
        this.emailService = emailService;
        this.refreshTokenService = refreshTokenService;
        this.securityAuditLog = securityAuditLog;
        this.executor = executor;
    }



    /**
     * Emails a reset link if the account exists; silently no-ops otherwise. The work runs in the background, so the
     * answer comes as fast for an unknown email as for a real one and its timing reveals nothing.
     */
    public void requestReset(String email) {
        String normalizedEmail = email.toLowerCase();
        executor.execute(() -> {
            try {
                userRepository.findByEmail(normalizedEmail).ifPresent(user -> {
                    String token = verificationTokenService.generate(user.getEmail(), TokenPurpose.PASSWORD_RESET);
                    emailService.sendPasswordResetEmail(user.getEmail(), token);
                });
            } catch (RuntimeException e) {
                log.warn("Password reset delivery failed", e);
            }
        });
    }

    /** Verifies the token and sets a new BCrypt-hashed password. */
    public void resetPassword(String token, String newRawPassword) {
        if (newRawPassword == null || newRawPassword.isBlank()) {
            throw new IllegalArgumentException("password must not be blank");
        }
        String email = verificationTokenService.verify(token, TokenPurpose.PASSWORD_RESET);
        User user = userRepository.findByEmail(email)
                .orElseThrow(() -> new JwtException("No account for this token"));

        user.setPassword(passwordEncoder.encode(newRawPassword));
        userRepository.save(user);
        refreshTokenService.revokeAll(user.getEmail());
        securityAuditLog.record(AuditAction.PASSWORD_RESET, user.getId(), "Parola a fost resetată");
        emailService.sendPasswordChangedNotice(user.getEmail());
    }
}
