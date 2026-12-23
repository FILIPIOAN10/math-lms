package ro.mathlms.assignment;

import org.junit.jupiter.api.Test;
import ro.mathlms.assignment.EarlierQuestions.Met;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

/** Which older questions a homework brings back, and in what order, with no database in sight. */
class EarlierQuestionsTest {

    private static final Instant NOW = Instant.parse("2026-12-23T10:00:00Z");

    private long next;

    /** A question on this topic the class had {@code days} ago, known by {@code knew} of 10 students. */
    private Met met(String topic, int days, int knew) {
        return met(topic, days, knew, 10);
    }

    private Met met(String topic, int days, int knew, int students) {
        long id = ++next;
        return new Met(id, "întrebarea " + id, topic, NOW.minus(days, ChronoUnit.DAYS), knew, students, true);
    }

    private static List<Met> choose(Met... met) {
        return EarlierQuestions.choose(List.of(met), Set.of(), Set.of(), NOW);
    }

    @Test
    void aTopicMetInTheLastTwoWeeksIsNotAnOldOneYet() {
        Met recent = met("fracții", 13, 5);
        Met old = met("radicali", 14, 5);

        assertThat(choose(recent, old)).containsExactly(old);
    }

    @Test
    void anOldQuestionWaitsWhileItsTopicIsStillWorkedOn() {
        Met old = met("fracții", 60, 5);
        Met lastWeek = met("fracții", 7, 5);

        assertThat(choose(old, lastWeek)).isEmpty();
    }

    @Test
    void aProblemSolvedOnPaperIsNotBroughtBackButSaysWhenItsTopicWasMet() {
        Met old = met("fracții", 60, 5);
        Met problem = new Met(++next, "problemă", "fracții", NOW.minus(3, ChronoUnit.DAYS), 0, 10, false);

        assertThat(choose(old, problem)).isEmpty();
        assertThat(choose(new Met(++next, "altă problemă", "arii", NOW.minus(30, ChronoUnit.DAYS), 0, 10, false))).isEmpty();
    }

    @Test
    void theTopicsOfTheNewTestAndItsOwnQuestionsAreLeftOut() {
        Met sameTopic = met("fracții", 30, 5);
        Met sameWords = met("radicali", 30, 5);
        Met good = met("arii", 30, 5);

        assertThat(EarlierQuestions.choose(List.of(sameTopic, sameWords, good), Set.of("fracții"),
                Set.of(sameWords.words()), NOW)).containsExactly(good);
    }

    @Test
    void oneOfEachTopicComesBeforeASecondOfAny() {
        Met fractions = met("fracții", 40, 4);
        Met moreFractions = met("fracții", 40, 5);
        Met roots = met("radicali", 30, 4);

        assertThat(choose(moreFractions, fractions, roots)).containsExactly(fractions, roots, moreFractions);
    }

    @Test
    void aTopicTheClassKnewBadlyReturnsSoonerThanOneItKnewWell() {
        Met knewWell = met("fracții", 40, 9);   // back after 8 weeks: not due yet
        Met knewSoSo = met("radicali", 40, 6);  // after 4 weeks
        Met knewBadly = met("arii", 40, 4);     // after 2 weeks

        assertThat(choose(knewWell, knewSoSo, knewBadly)).containsExactly(knewBadly, knewSoSo, knewWell);
    }

    @Test
    void aTopicLeftAloneForLongReturnsEvenIfItWentWell() {
        Met knewWellInAutumn = met("fracții", 180, 9);
        Met knewBadlyThisMonth = met("arii", 20, 4);

        assertThat(choose(knewBadlyThisMonth, knewWellInAutumn)).containsExactly(knewWellInAutumn, knewBadlyThisMonth);
    }

    @Test
    void ofATopicTheQuestionFewestKnewComesFirstThenTheOldest() {
        Met known = met("fracții", 50, 8);
        Met missed = met("fracții", 30, 4);
        Met missedLongAgo = met("fracții", 60, 4);

        assertThat(choose(known, missed, missedLongAgo)).containsExactly(missedLongAgo, missed, known);
    }

    @Test
    void aQuestionAlmostNobodyKnewIsTooHardOrMarkedWrongSoItStaysOut() {
        Met almostNobody = met("fracții", 30, 1, 5);
        Met aQuarter = met("fracții", 30, 2, 8);

        assertThat(choose(almostNobody, aQuarter)).containsExactly(aQuarter);
    }

    @Test
    void inAVerySmallClassAMissedQuestionIsWorthAskingAgain() {
        Met missedByTheOnlyStudent = met("fracții", 30, 0, 1);

        assertThat(choose(missedByTheOnlyStudent)).containsExactly(missedByTheOnlyStudent);
    }

    @Test
    void theSameQuestionInTwoTestsCountsOnceAsTheClassHadItLast() {
        Met first = new Met(++next, "Cât face 2+2?", "adunare", NOW.minus(90, ChronoUnit.DAYS), 3, 10, true);
        Met again = new Met(++next, "Cât face 2+2?", "adunare", NOW.minus(30, ChronoUnit.DAYS), 9, 10, true);
        Met other = met("adunare", 90, 6);

        assertThat(choose(again, first, other)).containsExactly(other, again);
    }

    @Test
    void theCopiesWeighWhatTheTestsOwnGrileUsuallyDo() {
        assertThat(EarlierQuestions.usualPoints(List.of(5, 1, 1, 2))).isEqualTo(1);
        assertThat(EarlierQuestions.usualPoints(List.of(5, 5, 2, 2, 3))).isEqualTo(2);
        assertThat(EarlierQuestions.usualPoints(List.of())).isEqualTo(1);
    }
}
