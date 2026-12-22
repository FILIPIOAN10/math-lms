package ro.mathlms.auth;

import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.SignatureException;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.Date;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Phase 2: one key per job, never JWT_SECRET, and a bad configuration stops the app instead of weakening it. */
class SecretKeysTest {

    private static final String JWT = "jwt-secret-at-least-32-characters-long!!";
    private static final String EMAIL = "email-token-secret-32-characters-long!!!";
    private static final String TOTP = "totp-encryption-key-32-characters-long!!";

    private final AuthProperties auth = new AuthProperties(List.of(), List.of(), JWT, 15);

    @Test
    void everyJobHasItsOwnKey() {
        SecretKeys keys = new SecretKeys(auth, new KeyProperties(EMAIL, TOTP, null));

        assertThat(keys.linkTokens().getEncoded()).isNotEqualTo(keys.accessTokens().getEncoded());
        assertThat(keys.totp().getEncoded()).isNotEqualTo(keys.totpLegacy().getEncoded());
        assertThat(keys.totpPrevious()).isEmpty();
    }

    @Test
    void withoutExplicitKeysTheyAreDerivedButStillDistinct() {
        SecretKeys keys = SecretKeys.derivedFrom(auth);

        assertThat(keys.linkTokens().getEncoded()).isNotEqualTo(keys.accessTokens().getEncoded());
        assertThat(keys.totp().getEncoded()).isNotEqualTo(keys.totpLegacy().getEncoded());
    }

    @Test
    void rejectsShortKeys() {
        assertThatThrownBy(() -> new SecretKeys(auth, new KeyProperties("too-short", TOTP, null)))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("EMAIL_TOKEN_SECRET");
        assertThatThrownBy(() -> new SecretKeys(auth, new KeyProperties(EMAIL, "too-short", null)))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("TOTP_ENC_KEY");
    }

    @Test
    void rejectsReusedKeys() {
        assertThatThrownBy(() -> new SecretKeys(auth, new KeyProperties(JWT, TOTP, null)))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("JWT_SECRET");
        assertThatThrownBy(() -> new SecretKeys(auth, new KeyProperties(EMAIL, JWT, null)))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("JWT_SECRET");
        assertThatThrownBy(() -> new SecretKeys(auth, new KeyProperties(EMAIL, EMAIL, null)))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("EMAIL_TOKEN_SECRET");
        assertThatThrownBy(() -> new SecretKeys(auth, new KeyProperties(EMAIL, TOTP, TOTP)))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("TOTP_ENC_KEY_PREVIOUS");
    }

    @Test
    void rejectsAPreviousTotpKeyWithoutANewOne() {
        assertThatThrownBy(() -> new SecretKeys(auth, new KeyProperties(EMAIL, null, TOTP)))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("TOTP_ENC_KEY_PREVIOUS");
    }

    /** JWT_SECRET opens sessions and nothing else: whoever has it still cannot write a password reset link. */
    @Test
    void aLinkSignedWithJwtSecretIsRefused() {
        SecretKeys explicit = new SecretKeys(auth, new KeyProperties(EMAIL, TOTP, null));
        assertThat(explicit.parseLinkToken(link(explicit.linkTokens())).getSubject()).isEqualTo("ana@scoala.ro");

        for (SecretKeys keys : List.of(explicit, SecretKeys.derivedFrom(auth))) {
            assertThatThrownBy(() -> keys.parseLinkToken(link(keys.accessTokens()))).isInstanceOf(SignatureException.class);
        }
    }

    @Test
    void aNewLinkIsNotAnAccessToken() {
        SecretKeys keys = new SecretKeys(auth, new KeyProperties(EMAIL, TOTP, null));

        assertThatThrownBy(() -> new JwtService(auth).extractEmail(link(keys.linkTokens())))
                .isInstanceOf(JwtException.class);
    }

    @Test
    void anOldLinkSignedWithJwtSecretIsNotAnAccessTokenEither() {
        String legacyLink = link(SecretKeys.derivedFrom(auth).accessTokens());

        assertThatThrownBy(() -> new JwtService(auth).extractEmail(legacyLink))
                .isInstanceOf(JwtException.class).hasMessageContaining("Not an access token");
    }

    private static String link(javax.crypto.SecretKey key) {
        return Jwts.builder().subject("ana@scoala.ro").claim("purpose", "PASSWORD_RESET")
                .expiration(Date.from(Instant.now().plusSeconds(3600)))
                .signWith(key).compact();
    }
}
