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

    @Test
    void aMissingNameFallsBackToTheIdAndAWindowsLineEndIsFine() {
        List<Block> blocks = FormulaBlocks.parse(":::formula id=pitagora\r\n$a^2+b^2=c^2$\r\n:::\r\n");
        assertThat(blocks).singleElement().satisfies(b -> {
            assertThat(b.name()).isEqualTo("pitagora");
            assertThat(b.latex()).isEqualTo("$a^2+b^2=c^2$");
        });
    }
}
