package ro.mathlms.auth;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Duration;
import java.util.Date;

/**
 * The "stop these emails" link of the weekly summary: a token signed with the link key (EMAIL_TOKEN_SECRET), naming the
 * account and {@link TokenPurpose#DIGEST_UNSUBSCRIBE}. Unlike the other emailed links it is not single-use - clicking it
 * twice switches the same setting off twice - and it lasts long enough for an old email to still work.
 */
@Component
public class UnsubscribeLinks {

    static final Duration TTL = Duration.ofDays(90);

    private final SecretKeys keys;
    private final Clock clock;

    public UnsubscribeLinks(SecretKeys keys, Clock clock) {
        this.keys = keys;
        this.clock = clock;
    }

    public String tokenFor(String email) {
        var now = clock.instant();
        return Jwts.builder()
                .subject(email)
                .claim("purpose", TokenPurpose.DIGEST_UNSUBSCRIBE.name())
                .issuedAt(Date.from(now))
                .expiration(Date.from(now.plus(TTL)))
                .signWith(keys.linkTokens())
                .compact();
    }

    /** The account's email; a tampered, expired or other-purpose token is a {@link JwtException}. */
    public String emailOf(String token) {
        Claims claims = keys.parseLinkToken(token);
        if (!TokenPurpose.DIGEST_UNSUBSCRIBE.name().equals(claims.get("purpose", String.class))) {
            throw new JwtException("Not an unsubscribe token");
        }
        return claims.getSubject();
    }
}
