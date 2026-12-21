package ro.mathlms.audit;

import org.junit.jupiter.api.Test;

import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;

class AuditTextTest {

    @Test
    void snippetFlattensWhitespaceAndCutsWithAnEllipsis() {
        assertThat(AuditText.snippet("  Fie   x\n= 2.\tCalculează ", 100)).isEqualTo("Fie x = 2. Calculează");
        assertThat(AuditText.snippet("Calculează aria triunghiului", 11)).isEqualTo("Calculează…");
        assertThat(AuditText.snippet("abc", 3)).isEqualTo("abc");
    }

    @Test
    void snippetOfNothingIsEmpty() {
        assertThat(AuditText.snippet(null, 10)).isEmpty();
    }

    @Test
    void snippetNeverEndsInASpaceBeforeTheEllipsis() {
        assertThat(AuditText.snippet("ab cd", 4)).isEqualTo("ab…");
    }

    @Test
    void questionNamesTheTestAndTheNumber() {
        assertThat(AuditText.question("Teză", "I.3")).isEqualTo("Teză · întrebarea I.3");
    }

    @Test
    void dateTimeIsInRomaniasTimeAcrossDaylightSaving() {
        assertThat(AuditText.dateTime(Instant.parse("2026-10-12T15:00:00Z"))).isEqualTo("12.10.2026 18:00"); // EEST, +3
        assertThat(AuditText.dateTime(Instant.parse("2026-12-21T15:00:00Z"))).isEqualTo("21.12.2026 17:00"); // EET, +2
        assertThat(AuditText.dateTime(null)).isEqualTo("—");
    }

    @Test
    void renamedFromOnlyWhenTheNameChanged() {
        assertThat(AuditText.renamedFrom("7A", "7B")).isEqualTo("fost „7A”");
        assertThat(AuditText.renamedFrom("7A", "7A")).isNull();
        assertThat(AuditText.renamedFrom(null, null)).isNull();
    }

    @Test
    void changesJoinWhatChangedInOrder() {
        AuditText.Changes changes = new AuditText.Changes()
                .addIf(true, "enunț")
                .addIf(false, "barem")
                .addIfDifferent(3, 5, "punctaj 3 → 5")
                .addIfDifferent("a", "a", "titlu");

        assertThat(changes.isEmpty()).isFalse();
        assertThat(changes.joined()).isEqualTo("enunț, punctaj 3 → 5");
    }

    @Test
    void noChangesJoinToNull() {
        AuditText.Changes changes = new AuditText.Changes().addIfDifferent(null, null, "x");
        assertThat(changes.isEmpty()).isTrue();
        assertThat(changes.joined()).isNull();
    }
}
