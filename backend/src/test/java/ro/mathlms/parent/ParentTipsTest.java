package ro.mathlms.parent;

import org.junit.jupiter.api.Test;
import ro.mathlms.parent.ParentTips.Level;
import ro.mathlms.parent.ParentTips.TipDto;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class ParentTipsTest {

    private static List<String> titles(List<Level> levels, int reviewLeft, int openMistakes) {
        return ParentTips.tips(levels, reviewLeft, openMistakes).stream().map(TipDto::title).toList();
    }

    @Test
    void theTwoWeakestChaptersComeFirstThenTheReviewAndTheMistakes() {
        List<Level> levels = List.of(new Level("Ecuații", 55, 8), new Level("Fracții", 32, 5), new Level("Procente", 60, 4));
        assertThat(titles(levels, 1, 7)).containsExactly("Fracții, 32%", "Ecuații, 55%",
                "Recapitularea de azi: 1 întrebare", "Caietul de greșeli: 7 de lucrat");
    }

    @Test
    void aChapterWithFewAnswersOrGoingWellIsLeftOut() {
        assertThat(titles(List.of(new Level("Puține", 0, 2), new Level("Bine", 70, 9), new Level("Fără", null, 0)), 0, 0))
                .isEmpty();
        assertThat(titles(List.of(new Level("La limită", 69, 3)), 0, 0)).containsExactly("La limită, 69%");
    }

    @Test
    void theAdviceChangesAtForty() {
        List<TipDto> tips = ParentTips.tips(List.of(new Level("A", 39, 3), new Level("B", 40, 3)), 0, 0);
        assertThat(tips.get(0).text()).startsWith("Recitiți împreună lecția");
        assertThat(tips.get(1).text()).startsWith("Copilul știe o parte");
    }

    /** The class's chapter and the EN one can have the same name: the parent reads it once, at its lower level. */
    @Test
    void theSameNameCountsOnce() {
        assertThat(titles(List.of(new Level("Fracții", 50, 4), new Level("Fracții", 30, 4), new Level("Arii", 60, 4)), 0, 0))
                .containsExactly("Fracții, 30%", "Arii, 60%");
    }
}
