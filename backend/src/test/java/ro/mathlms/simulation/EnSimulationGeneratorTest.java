package ro.mathlms.simulation;

import org.junit.jupiter.api.Test;
import ro.mathlms.simulation.EnSimulationGenerator.Candidate;
import ro.mathlms.simulation.EnSimulationGenerator.Paper;
import ro.mathlms.simulation.EnSimulationGenerator.Section;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

class EnSimulationGeneratorTest {

    /** {@code n} candidates of a section, each on its own chapter (ids from {@code firstId}). */
    private static List<Candidate> many(Section section, long firstId, int n, boolean seen) {
        List<Candidate> list = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            list.add(new Candidate(firstId + i, section, 100L + (firstId + i) % 40, seen, false));
        }
        return list;
    }

    private static List<Candidate> fullBank() {
        List<Candidate> bank = new ArrayList<>();
        bank.addAll(many(Section.I, 1, 20, false));
        bank.addAll(many(Section.II, 101, 20, false));
        bank.addAll(many(Section.III, 201, 20, false));
        return bank;
    }

    @Test
    void aFullPaperHasSixQuestionsInEachOfTheThreeSections() {
        Paper paper = EnSimulationGenerator.generate(fullBank(), 42L);

        assertThat(paper.missing()).isEmpty();
        assertThat(paper.items(Section.I)).hasSize(6);
        assertThat(paper.items(Section.II)).hasSize(6);
        assertThat(paper.items(Section.III)).hasSize(6);
        assertThat(paper.items(Section.I)).allMatch(id -> id < 100);
        assertThat(paper.items(Section.III)).allMatch(id -> id > 200);
    }

    @Test
    void noChapterComesTwiceInSectionI() {
        List<Candidate> bank = new ArrayList<>(fullBank());
        // ten more grile, all on one chapter
        for (int i = 0; i < 10; i++) {
            bank.add(new Candidate(50L + i, Section.I, 999L, false, false));
        }
        for (long seed = 0; seed < 20; seed++) {
            Paper paper = EnSimulationGenerator.generate(bank, seed);
            List<Long> chapters = paper.items(Section.I).stream()
                    .map(id -> bank.stream().filter(c -> c.itemId() == id).findFirst().orElseThrow().chapterId())
                    .toList();
            assertThat(new HashSet<>(chapters)).hasSize(chapters.size());
        }
    }

    @Test
    void questionsAlreadySeenComeOnlyWhenTheBankRunsShort() {
        List<Candidate> bank = new ArrayList<>(fullBank());
        bank.replaceAll(c -> c.section() == Section.I && c.itemId() <= 14
                ? new Candidate(c.itemId(), c.section(), c.chapterId(), true, false) : c);

        Paper paper = EnSimulationGenerator.generate(bank, 7L);
        assertThat(paper.items(Section.I)).allMatch(id -> id > 14); // 6 unseen are there: 15..20

        List<Candidate> scarce = new ArrayList<>(many(Section.I, 1, 8, true));
        scarce.addAll(many(Section.I, 9, 2, false));
        scarce.addAll(many(Section.II, 101, 6, false));
        scarce.addAll(many(Section.III, 201, 6, false));
        Paper fallback = EnSimulationGenerator.generate(scarce, 7L);
        assertThat(fallback.items(Section.I)).hasSize(6).contains(9L, 10L);
    }

    @Test
    void theSameSeedGivesTheSamePaperAndAnotherSeedUsuallyAnother() {
        Paper one = EnSimulationGenerator.generate(fullBank(), 123L);
        Paper same = EnSimulationGenerator.generate(fullBank(), 123L);
        assertThat(same.items(Section.I)).isEqualTo(one.items(Section.I));
        assertThat(same.items(Section.III)).isEqualTo(one.items(Section.III));

        Set<List<Long>> papers = new HashSet<>();
        for (long seed = 0; seed < 10; seed++) {
            papers.add(EnSimulationGenerator.generate(fullBank(), seed).items(Section.I));
        }
        assertThat(papers.size()).isGreaterThan(1);
    }

    @Test
    void weakChaptersTakeAtMostThirtyPercentOfThePaper() {
        List<Candidate> bank = new ArrayList<>(fullBank());
        bank.replaceAll(c -> new Candidate(c.itemId(), c.section(), c.chapterId(), c.seen(), true)); // all "weak"
        bank.addAll(many(Section.I, 61, 10, false));
        bank.addAll(many(Section.II, 161, 10, false));
        bank.addAll(many(Section.III, 261, 10, false));

        Paper paper = EnSimulationGenerator.generate(bank, 3L);
        long weak = paper.all().stream().filter(id -> bank.stream().anyMatch(c -> c.itemId() == id && c.weak())).count();
        assertThat(weak).isLessThanOrEqualTo(5); // 30% of 18
    }

    @Test
    void theWeakCapNeverLeavesAPaperShortWhenOnlyWeakQuestionsAreLeft() {
        List<Candidate> bank = new ArrayList<>(fullBank());
        bank.replaceAll(c -> new Candidate(c.itemId(), c.section(), c.chapterId(), c.seen(), true)); // all "weak"

        Paper paper = EnSimulationGenerator.generate(bank, 3L);
        assertThat(paper.missing()).isEmpty();
        assertThat(paper.all()).hasSize(18);
    }

    /** {@code n} grile written under a section's heading, each on its own chapter. */
    private static List<Candidate> grile(Section section, long firstId, int n) {
        List<Candidate> list = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            list.add(new Candidate(firstId + i, section, firstId + i, false, false, true));
        }
        return list;
    }

    @Test
    void grileStayInTheSectionTheyWereWrittenFor() {
        List<Candidate> bank = new ArrayList<>(grile(Section.I, 1, 8));
        bank.addAll(grile(Section.II, 101, 8));
        bank.addAll(many(Section.III, 201, 6, false));
        for (long seed = 0; seed < 20; seed++) {
            Paper paper = EnSimulationGenerator.generate(bank, seed);
            assertThat(paper.missing()).isEmpty();
            assertThat(paper.items(Section.I)).hasSize(6).allMatch(id -> id < 100);
            assertThat(paper.items(Section.II)).hasSize(6).allMatch(id -> id > 100 && id < 200);
        }
    }

    @Test
    void grileLeftOverInOneSectionStandInOnlyForWhatTheOtherLacks() {
        List<Candidate> shortOfII = new ArrayList<>(grile(Section.I, 1, 12));
        shortOfII.addAll(many(Section.II, 101, 2, false)); // two numbers
        shortOfII.addAll(many(Section.III, 201, 6, false));
        Paper paper = EnSimulationGenerator.generate(shortOfII, 5L);
        assertThat(paper.missing()).isEmpty();
        assertThat(paper.items(Section.II)).hasSize(6).contains(101L, 102L); // its own first, then four grile
        assertThat(paper.all()).doesNotHaveDuplicates().hasSize(18);

        List<Candidate> shortOfI = new ArrayList<>(grile(Section.I, 1, 3));
        shortOfI.addAll(grile(Section.II, 101, 12));
        shortOfI.addAll(many(Section.III, 201, 6, false));
        Paper other = EnSimulationGenerator.generate(shortOfI, 5L);
        assertThat(other.missing()).isEmpty();
        assertThat(other.items(Section.I)).hasSize(6).contains(1L, 2L, 3L);
        assertThat(other.all()).doesNotHaveDuplicates().hasSize(18);
    }

    @Test
    void anAnswerTypedAsANumberNeverStandsInForAGrila() {
        List<Candidate> bank = new ArrayList<>(grile(Section.I, 1, 3));
        bank.addAll(many(Section.II, 101, 20, false));
        bank.addAll(many(Section.III, 201, 6, false));

        assertThat(EnSimulationGenerator.generate(bank, 1L).missing()).containsExactly(Section.I);
    }

    @Test
    void aBankShortOfProblemsSaysWhichSectionIsMissing() {
        List<Candidate> bank = new ArrayList<>(many(Section.I, 1, 10, false));
        bank.addAll(many(Section.II, 101, 10, false));
        bank.addAll(many(Section.III, 201, 3, false));

        Paper paper = EnSimulationGenerator.generate(bank, 1L);
        assertThat(paper.missing()).containsExactly(Section.III);
    }
}
