package ro.mathlms.review;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;
import ro.mathlms.review.ChapterPracticeLog.Answer;

/** Audit L5: what the study plan ticks from the answers checked on the practice page, newest answer first. */
class PracticeEvidenceTest {

    /** {@code marks}: one answer per question, newest first, "x" right and "-" wrong; the question ids count down. */
    private static List<Answer> answers(long firstId, String marks) {
        List<Answer> list = new ArrayList<>();
        for (int i = 0; i < marks.length(); i++) {
            list.add(new Answer(firstId - i, marks.charAt(i) == 'x'));
        }
        return list;
    }

    private static List<Answer> concat(List<Answer> newer, List<Answer> older) {
        List<Answer> all = new ArrayList<>(newer);
        all.addAll(older);
        return all;
    }

    @Test
    void thePracticeStepIsItsRoundsAnswered() {
        // more grile than a round: two rounds of five
        assertThat(PracticeEvidence.practiceDone(12, answers(100, "x-x-x-x-x"))).isFalse();
        assertThat(PracticeEvidence.practiceDone(12, answers(100, "x-x-x-x-x-"))).isTrue();
        // every grilă fits in one round: that round
        assertThat(PracticeEvidence.practiceDone(3, answers(100, "--"))).isFalse();
        assertThat(PracticeEvidence.practiceDone(3, answers(100, "---"))).isTrue();
        // nothing to practise, nothing to tick
        assertThat(PracticeEvidence.practiceDone(0, answers(100, "xxxxx"))).isFalse();
    }

    @Test
    void aMiniTestIsPassedWithFourInFiveRight() {
        assertThat(PracticeEvidence.miniTestPassed(9, answers(100, "xx-xx"))).isTrue();
        assertThat(PracticeEvidence.miniTestPassed(9, answers(100, "x-x-x"))).isFalse();
        assertThat(PracticeEvidence.miniTestPassed(9, answers(100, "xxxx"))).isFalse(); // a round not finished
        assertThat(PracticeEvidence.miniTestPassed(0, List.of())).isFalse();
    }

    @Test
    void aSmallChaptersMiniTestIsAllItsGrile() {
        assertThat(PracticeEvidence.passMark(5)).isEqualTo(4);
        assertThat(PracticeEvidence.passMark(3)).isEqualTo(3);
        assertThat(PracticeEvidence.passMark(2)).isEqualTo(2);
        assertThat(PracticeEvidence.miniTestPassed(2, answers(100, "xx"))).isTrue();
        assertThat(PracticeEvidence.miniTestPassed(2, answers(100, "x-"))).isFalse();
        // one grilă: the student's latest answer to it
        assertThat(PracticeEvidence.miniTestPassed(1, List.of(new Answer(7, true), new Answer(7, false)))).isTrue();
    }

    @Test
    void onlyTheLastRoundCounts() {
        List<Answer> sameFiveTwice = concat(answers(100, "xxxxx"), answers(100, "-----"));
        assertThat(PracticeEvidence.miniTestPassed(5, sameFiveTwice)).isTrue();
        assertThat(PracticeEvidence.miniTestPassed(5, concat(answers(100, "x--xx"), answers(100, "xxxxx")))).isFalse();
        // the practice rounds before the mini test do not make up for it
        assertThat(PracticeEvidence.miniTestPassed(12, concat(answers(100, "xx---"), answers(200, "xxxxxxxxxx"))))
                .isFalse();
    }

    @Test
    void aQuestionSentAgainRightAwayCountsOnce() {
        // the reply to the third question was lost and the student pressed „Verifică” again
        List<Answer> resent = List.of(new Answer(5, true), new Answer(4, true), new Answer(3, true),
                new Answer(3, true), new Answer(2, false), new Answer(1, true));
        assertThat(PracticeEvidence.miniTestPassed(8, resent)).isTrue();
    }

    @Test
    void aRoundIsFiveDifferentQuestions() {
        List<Answer> repeated = List.of(new Answer(5, true), new Answer(4, true), new Answer(5, true),
                new Answer(4, true), new Answer(3, true));
        assertThat(PracticeEvidence.miniTestPassed(8, repeated)).isFalse();
    }
}
