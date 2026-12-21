package ro.mathlms.auth;

import org.junit.jupiter.api.Test;

import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;

class TotpRecoveryCodeTest {

    @Test
    void aNewCodeIsUnusedAndKeepsOnlyItsHash() {
        TotpRecoveryCode code = new TotpRecoveryCode(7L, "a".repeat(64));

        assertThat(code.getUserId()).isEqualTo(7L);
        assertThat(code.getCodeHash()).hasSize(64);
        assertThat(code.getUsedAt()).isNull();
    }

    @Test
    void usingItRecordsWhen() {
        TotpRecoveryCode code = new TotpRecoveryCode(7L, "b".repeat(64));
        Instant now = Instant.parse("2026-12-21T10:00:00Z");

        code.use(now);

        assertThat(code.getUsedAt()).isEqualTo(now);
    }
}
