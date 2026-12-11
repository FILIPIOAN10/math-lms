package ro.mathlms.misconception;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class MisconceptionTest {

    @Test
    void theNameIsTrimmedAndItsSpacesMadeOne() {
        Misconception m = new Misconception("  Adună   numărătorii  și numitorii ", "  ", null, 3L);

        assertThat(m.getName()).isEqualTo("Adună numărătorii și numitorii");
        assertThat(m.getExplanation()).isNull();
        assertThat(m.getCreatedBy()).isEqualTo(3L);
        assertThat(m.getCreatedAt()).isNotNull();
    }

    @Test
    void aBlankOrTooLongNameIsRefused() {
        assertThatThrownBy(() -> new Misconception(" ", null, null, null)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new Misconception("a".repeat(Misconception.MAX_NAME + 1), null, null, null))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new Misconception("Ok", "b".repeat(Misconception.MAX_EXPLANATION + 1), null, null))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void describingItAgainChangesNameAndExplanation() {
        Misconception m = new Misconception("Confundă aria cu perimetrul", null, null, null);

        m.describe("Confundă perimetrul cu aria", " Aria se măsoară în $cm^2$. ", null);

        assertThat(m.getName()).isEqualTo("Confundă perimetrul cu aria");
        assertThat(m.getExplanation()).isEqualTo("Aria se măsoară în $cm^2$.");
    }

    @Test
    void twoWordingsOfOneExplanationShareAKey() {
        assertThat(MisconceptionService.key("  A adunat   numitorii. ")).isEqualTo(MisconceptionService.key("a adunat numitorii."));
    }
}
