package ro.mathlms.formulas;

import org.junit.jupiter.api.Test;
import ro.mathlms.formulas.FormulaBlocks.Block;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class FormulaBlocksTest {

    @Test
    void readsTheFormulaBlocksOfALessonInOrder() {
        String markdown = """
                # Trapezul

                Text înainte.

                :::formula id=aria-trapez name="Aria trapezului"
                $A = \\frac{(B+b)\\cdot h}{2}$
                :::

                Între ele.
                :::formula id=linia-mijlocie name="Linia mijlocie"
                $m = \\frac{B+b}{2}$
                :::
                """;
        List<Block> blocks = FormulaBlocks.parse(markdown);
        assertThat(blocks).extracting(Block::slug).containsExactly("aria-trapez", "linia-mijlocie");
        assertThat(blocks.get(0).name()).isEqualTo("Aria trapezului");
        assertThat(blocks.get(0).latex()).isEqualTo("$A = \\frac{(B+b)\\cdot h}{2}$");
    }

    @Test
    void ignoresABlockWithoutIdOrBodyOrNeverClosed() {
        assertThat(FormulaBlocks.parse(":::formula name=\"Fără id\"\n$x$\n:::\n")).isEmpty();
        assertThat(FormulaBlocks.parse(":::formula id=gol name=\"Gol\"\n:::\n")).isEmpty();
        assertThat(FormulaBlocks.parse(":::formula id=deschis name=\"Deschis\"\n$x$\n")).isEmpty();
        assertThat(FormulaBlocks.parse(null)).isEmpty();
    }

    /** The same lesson and the same expected blocks as frontend/src/lib/formulaBlocks.test.ts: both sides must agree. */
    static final String SECTION_LESSON = String.join("\n",
            "# G3 · Triunghiul",
            "",
            "## Definiții",
            "",
            "- Un rând cu $x$ în afara secțiunii nu e formulă.",
            "",
            "## Formule și proprietăți",
            "",
            "- Distanța dintre două puncte $A$ și $B$ are formula: $AB = \\sqrt{(x_B - x_A)^2}$.",
            "- **Teorema bisectoarei:** Dacă $AD$ este bisectoare, atunci $\\frac{AB}{AC} = \\frac{BD}{DC}$.",
            "- **L.U.L.** (Latură-Unghi-Latură): fără formulă.",
            "- Distanța dintre două puncte pe axa $Ox$ este $|a - b|$.",
            "- $a^2 + b^2 = c^2$",
            "",
            "## Tipuri de probleme EN",
            "",
            "- Încă un rând cu $y$, după secțiune.");

    @Test
    void theBulletsWithMathOfTheFormulasSectionAreFormulasWithANameAndAStableId() {
        List<Block> blocks = FormulaBlocks.parse(SECTION_LESSON);
        assertThat(blocks).extracting(Block::slug).containsExactly(
                "distanta-dintre-doua-puncte", "teorema-bisectoarei", "distanta-dintre-doua-puncte-pe-axa", "formula-5");
        assertThat(blocks).extracting(Block::name).containsExactly(
                "Distanța dintre două puncte", "Teorema bisectoarei", "Distanța dintre două puncte pe axa", "Formula 5");
        assertThat(blocks.get(0).latex()).isEqualTo("Distanța dintre două puncte $A$ și $B$ are formula: $AB = \\sqrt{(x_B - x_A)^2}$.");
        assertThat(blocks.get(1).latex()).isEqualTo("Dacă $AD$ este bisectoare, atunci $\\frac{AB}{AC} = \\frac{BD}{DC}$.");
    }

    @Test
    void aLongNameIsCutAtAWordAndTheSameNameTwiceGetsANumber() {
        List<Block> blocks = FormulaBlocks.parse(String.join("\n",
                "## Formule și proprietăți",
                "- Aria triunghiului determinat de axele de coordonate și graficul funcției se calculează ca aria $A$.",
                "- Simetricul punctului $M$ față de $O$.",
                "- Simetricul punctului $M$ față de $Ox$.",
                "- **Amplificarea cu un număr natural $n \\neq 0$:** $\\frac{a}{b} = \\frac{an}{bn}$"));
        assertThat(blocks.get(0).name()).isEqualTo("Aria triunghiului determinat de axele de coordonate și…");
        assertThat(blocks).extracting(Block::slug).containsSubsequence("simetricul-punctului", "simetricul-punctului-2");
        assertThat(blocks.get(3).name()).isEqualTo("Amplificarea cu un număr natural");
        assertThat(blocks.get(3).latex()).isEqualTo("$\\frac{a}{b} = \\frac{an}{bn}$");
    }

    @Test
    void aMissingNameFallsBackToTheIdAndAWindowsLineEndIsFine() {
        List<Block> blocks = FormulaBlocks.parse(":::formula id=pitagora\r\n$a^2+b^2=c^2$\r\n:::\r\n");
        assertThat(blocks).singleElement().satisfies(b -> {
            assertThat(b.name()).isEqualTo("pitagora");
            assertThat(b.latex()).isEqualTo("$a^2+b^2=c^2$");
        });
    }
}
