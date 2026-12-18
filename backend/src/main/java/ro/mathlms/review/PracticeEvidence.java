package ro.mathlms.review;

import java.util.ArrayList;
import java.util.List;
import ro.mathlms.review.ChapterPracticeLog.Answer;

/**
 * What the study plan ticks from the answers checked on the chapter practice page (audit L5), newest answer first: the
 * practice step is its rounds answered, the mini test its round with at least 4 in 5 right. The same rules as the page
 * itself (frontend lib/studyPlan.ts), applied to answers the server checked.
 */
final class PracticeEvidence {

    /** Rounds the practice step asks, when the chapter has more grile than one round holds. */
    static final int ROUNDS = 2;

    private PracticeEvidence() {
    }

    /** Questions in one round: five, or every grilă of a chapter with fewer. */
    static int roundSize(int available) {
        return Math.min(available, ChapterPracticeService.SIZE);
    }

    /** Right answers a mini test of {@code questions} needs: 4 in 5, rounded up (3 of 3, 2 of 2). */
    static int passMark(int questions) {
        return (questions * 4 + 4) / 5;
    }

    /** Two rounds answered, or one when a round holds every grilă: a second would only bring the same ones again. */
    static boolean practiceDone(int available, List<Answer> newestFirst) {
        int rounds = available > ChapterPracticeService.SIZE ? ROUNDS : 1;
        return available > 0 && newestFirst.size() >= rounds * roundSize(available);
    }

    /**
     * The last round answered passed: its answers, newest first, back to where it began - a question sent again right
     * away (its reply lost on the way) counts once - and they are as many different questions as a round holds.
     */
    static boolean miniTestPassed(int available, List<Answer> newestFirst) {
        int size = roundSize(available);
        List<Answer> round = new ArrayList<>();
        for (Answer answer : newestFirst) {
            if (!round.isEmpty() && round.getLast().itemId() == answer.itemId()) {
                continue; // the same question sent again
            }
            if (round.size() == size) {
                break; // an earlier round
            }
            round.add(answer);
        }
        long questions = round.stream().map(Answer::itemId).distinct().count();
        long right = round.stream().filter(Answer::correct).count();
        return size > 0 && questions == size && right >= passMark(size);
    }
}
