package ro.mathlms.enchapter;

import org.junit.jupiter.api.Test;

import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

/** The reference to the book page that takes the place of a drawing nobody approved. */
class LessonDrawingsTest {

    @Test
    void anApprovedDrawingStaysAndAnyOtherBecomesTheReferenceToTheBookPage() {
        String text = "Unu:\n\n![Triunghiul ABC](desen:4)\n\nDoi:\n\n![Pătratul MNPQ](desen:41)\n\nGata.";

        assertThat(LessonDrawings.onlyApproved(text, Set.of(4L)))
                .isEqualTo("Unu:\n\n![Triunghiul ABC](desen:4)\n\nDoi:\n\n*(Pătratul MNPQ: o vezi pe pagina din carte.)*\n\nGata.");
        assertThat(LessonDrawings.onlyApproved(text, Set.of())).doesNotContain("desen:");
    }

    @Test
    void theDescriptionReadsAsASentence() {
        assertThat(LessonDrawings.onlyApproved("![Unghiul A are 90°.](desen:1)", Set.of()))
                .isEqualTo("*(Unghiul A are 90°: o vezi pe pagina din carte.)*");
        assertThat(LessonDrawings.onlyApproved("![Figură](desen:1)", Set.of())).isEqualTo("*(O figură: o vezi pe pagina din carte.)*");
        assertThat(LessonDrawings.onlyApproved("![ ](desen:1)", Set.of())).isEqualTo("*(O figură: o vezi pe pagina din carte.)*");
    }

    @Test
    void formulasInTheDescriptionAndOtherLinksAreLeftAlone() {
        assertThat(LessonDrawings.onlyApproved("![Segmentul $AB = \\frac{1}{2}$](desen:1)", Set.of()))
                .isEqualTo("*(Segmentul $AB = \\frac{1}{2}$: o vezi pe pagina din carte.)*");
        String other = "![Poza](poza:3) și [un link](https://exemplu.ro) și n! [2](x)";
        assertThat(LessonDrawings.onlyApproved(other, Set.of())).isEqualTo(other);
    }

    @Test
    void anIdNoDrawingHasIsNeverLetThrough() {
        assertThat(LessonDrawings.onlyApproved("![Cerc](desen:99999999999999999999999)", Set.of(1L)))
                .isEqualTo("*(Cerc: o vezi pe pagina din carte.)*");
    }
}
