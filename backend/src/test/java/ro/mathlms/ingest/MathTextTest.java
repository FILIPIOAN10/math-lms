package ro.mathlms.ingest;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import static org.assertj.core.api.Assertions.assertThat;

class MathTextTest {

    @ParameterizedTest
    @CsvSource(delimiter = '|', textBlock = """
            Rezultatul calculului 2 + 3 · 4 este egal cu:            | Rezultatul calculului $2 + 3 \\cdot 4$ este egal cu:
            Dacă x = 3, atunci 2x − 1 este                          | Dacă $x = 3$, atunci $2x - 1$ este
            Știind că AB = 6 cm, aflați aria.                      | Știind că $AB = 6$ cm, aflați aria.
            Numărul √16 este natural.                               | Numărul $\\sqrt{16}$ este natural.
            Unghiul are 30°.                                        | Unghiul are $30^\\circ$.
            Suma a 3 + 4 numere                                     | Suma a $3 + 4$ numere
            Media numerelor 2,5 și 3,5 este 3                       | Media numerelor 2,5 și 3,5 este 3
            Un elev are 12 ani.                                     | Un elev are 12 ani.
            Fie x ≤ 2,5.                                            | Fie $x \\le 2{,}5$.
            """)
    void writesTheMathematicsInLatexAndLeavesTheProse(String raw, String expected) {
        MathText.Result result = MathText.toLatex(raw.strip());
        assertThat(result.ok()).isTrue();
        assertThat(result.text()).isEqualTo(expected.strip());
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', textBlock = """
            Costă 5$ și un pix 3$.
            Fie mulțimea A = {1, 2} ∪ {3}.
            Fie √ al lui doi.
            Aria pătratului este 36 cm².
            """)
    void refusesWhatItCannotTranscribeWithCertainty(String raw) {
        assertThat(MathText.toLatex(raw).ok()).isFalse();
    }

    @org.junit.jupiter.api.Test
    void cedillasBecomeCommasBelow() {
        assertThat(MathText.clean("Aflaţi suma şi\u00A0media")).isEqualTo("Aflați suma și media");
    }
}
