package ro.mathlms.auth;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import ro.mathlms.common.ErasureStep;

/** What {@code auth} holds about a person, for the GDPR endpoints. */
@Configuration(proxyBeanMethods = false)
public class AuthPersonalData {

    @Bean
    @Order(180)
    public ErasureStep authErasure(TotpRecoveryCodeRepository recoveryCodes, RefreshTokenService refreshTokens) {
        return erasure -> {
            // A credential like the password (User.erase drops the secret).
            recoveryCodes.deleteByUserId(erasure.userId());
            // Every login session is revoked before the email changes (sessions are keyed by email).
            refreshTokens.revokeAll(erasure.email());
        };
    }
}
