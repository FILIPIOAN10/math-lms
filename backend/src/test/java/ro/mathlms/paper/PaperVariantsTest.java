package ro.mathlms.paper;

import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** 7.3: the order of one printed variant — deterministic, different per letter, never across EN sections. */
class PaperVariantsTest {

    record Q(int id, String section) {
    }

    private static List<Q> paper(int perSection, String... sections) {
        List<Q> items = new ArrayList<>();
        int id = 1;
        for (String section : sections) {
            for (int i = 0; i < perSection; i++) {
                items.add(new Q(id++, section));
            }
        }
        return items;
    }

    @Test
    void sameSeedAndLetterGiveTheSameOrder() {
        List<Q> items = paper(8, (String) null);
        assertThat(PaperVariants.items(items, Q::section, 42L, 'B', 2))
                .isEqualTo(PaperVariants.items(items, Q::section, 42L, 'B', 2));
    }

    @Test
    void variantsADifferFromB() {
        List<Q> items = paper(8, (String) null);
        assertThat(PaperVariants.items(items, Q::section, 42L, 'A', 2))
                .isNotEqualTo(PaperVariants.items(items, Q::section, 42L, 'B', 2))
                .containsExactlyInAnyOrderElementsOf(items);
    }

    @Test
    void oneVariantKeepsTheTeachersOrder() {
        List<Q> items = paper(8, (String) null);
        assertThat(PaperVariants.items(items, Q::section, 42L, 'A', 1)).isEqualTo(items);
    }

    @Test
    void enSectionsNeverMix() {
        List<Q> items = paper(6, "SUBIECTUL I", "SUBIECTUL II", "SUBIECTUL III");
        for (char letter : "ABCD".toCharArray()) {
            List<Q> shuffled = PaperVariants.items(items, Q::section, 7L, letter, 4);
            assertThat(shuffled.subList(0, 6)).allMatch(q -> "SUBIECTUL I".equals(q.section()));
            assertThat(shuffled.subList(6, 12)).allMatch(q -> "SUBIECTUL II".equals(q.section()));
            assertThat(shuffled.subList(12, 18)).allMatch(q -> "SUBIECTUL III".equals(q.section()));
        }
    }

    @Test
    void optionsAreShuffledPerVariantAndTheRightLetterFollows() {
        List<String> options = List.of("corect", "b", "c", "d");
        List<String> a = PaperVariants.options(options, 99L, 'A', 2, 5L);
        List<String> b = PaperVariants.options(options, 99L, 'B', 2, 5L);
        assertThat(a).containsExactlyInAnyOrderElementsOf(options);
        assertThat(b).containsExactlyInAnyOrderElementsOf(options);
        // Over a few questions at least one grilă's right answer sits under another letter in B than in A.
        boolean moved = false;
        for (long item = 1; item <= 10; item++) {
            moved |= PaperVariants.options(options, 99L, 'A', 2, item).indexOf("corect")
                    != PaperVariants.options(options, 99L, 'B', 2, item).indexOf("corect");
        }
        assertThat(moved).isTrue();
        assertThat(PaperVariants.letter(b.indexOf("corect"))).isEqualTo(String.valueOf((char) ('a' + b.indexOf("corect"))));
    }

    @Test
    void lettersOutsideThePrintingAreRefused() {
        assertThat(PaperVariants.valid('A', 1)).isTrue();
        assertThat(PaperVariants.valid('B', 1)).isFalse();
        assertThat(PaperVariants.valid('B', 2)).isTrue();
        assertThat(PaperVariants.valid('C', 2)).isFalse();
        assertThat(PaperVariants.valid('D', 4)).isTrue();
        assertThat(PaperVariants.valid('E', 4)).isFalse();
        assertThatThrownBy(() -> PaperVariants.letters(3)).isInstanceOf(IllegalArgumentException.class);
        assertThat(PaperVariants.letters(4)).containsExactly("A", "B", "C", "D");
    }
}
