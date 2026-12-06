package ro.mathlms.auth;

import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import ro.mathlms.user.AccountStatus;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

/**
 * Authenticates local (email/password) accounts. Only fully approved
 * ({@link AccountStatus#ACTIVE}) accounts are allowed a session; verified but
 * still-pending accounts get a distinct, safe-to-reveal reason.
 */
@Service
public class LoginService {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    // Checked against when there is no password to check, so an unknown email takes as long as a wrong password.
    private final String dummyPasswordHash;

    public LoginService(UserRepository userRepository, PasswordEncoder passwordEncoder) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.dummyPasswordHash = passwordEncoder.encode(java.util.UUID.randomUUID().toString());
    }

    public User authenticate(String email, String rawPassword) {
        User user = userRepository.findByEmail(email.toLowerCase()).orElse(null);
        // No account, a GDPR-erased one (a tombstone) or a Google-only one (no local password): never a valid login.
        // The hash is checked either way, so the answer's timing does not tell which emails have an account.
        boolean hasLocalPassword = user != null && !user.isErased() && user.getPassword() != null;
        boolean matches = passwordEncoder.matches(rawPassword, hasLocalPassword ? user.getPassword() : dummyPasswordHash);
        if (!hasLocalPassword || !matches) {
            throw new BadCredentialsException("Invalid credentials");
        }

        if (!user.isEmailVerified()) {
            throw AccountNotActiveException.emailNotVerified();
        }
        if (user.getStatus() != AccountStatus.ACTIVE) {
            throw AccountNotActiveException.forStatus(user.getStatus());
        }

        return user;
    }
}
