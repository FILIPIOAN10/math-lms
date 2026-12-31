package ro.mathlms.parent;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.content.RoCount;
import ro.mathlms.mastery.EnMasteryService;
import ro.mathlms.mastery.MasteryService;
import ro.mathlms.mistakes.MistakeNotebookService;
import ro.mathlms.review.ReviewService;
import ro.mathlms.user.User;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.stream.Stream;

/**
 * „Ce poți face acasă": what a parent who may not know the maths can do this evening. The child's two weakest chapters
 * with enough answers to mean something, then today's review and the open mistakes. Fixed texts, no model.
 */
@Service
public class ParentTips {

    /** Fewer answered questions than this say nothing about a chapter. */
    static final int MIN_QUESTIONS = 3;
    /** From here up a chapter needs no help at home. */
    static final int GOOD_FROM = 70;
    static final int LOW_UNDER = 40;
    static final int MAX_CHAPTERS = 2;

    public record TipDto(String title, String text) {
    }

    /** A chapter's level, whether the class's own or an EN one. */
    record Level(String title, Integer percent, int questions) {
    }

    private final ParentService parents;
    private final MasteryService mastery;
    private final EnMasteryService enMastery;
    private final MistakeNotebookService mistakes;
    private final ReviewService review;

    public ParentTips(ParentService parents, MasteryService mastery, EnMasteryService enMastery,
                      MistakeNotebookService mistakes, ReviewService review) {
        this.parents = parents;
        this.mastery = mastery;
        this.enMastery = enMastery;
        this.mistakes = mistakes;
        this.review = review;
    }

    @Transactional(readOnly = true)
    public List<TipDto> forChild(String parentEmail, Long studentId) {
        User child = parents.ownChild(parentEmail, studentId);
        List<Level> levels = Stream.concat(
                enMastery.forStudent(child).stream().map(c -> new Level(c.title(), c.percent(), c.questions())),
                mastery.forStudent(child.getEmail()).stream()
                        .map(c -> new Level(c.chapterTitle(), c.percent(), c.questions()))).toList();
        return tips(levels, review.status(child.getId()).remainingToday(), mistakes.summary(child.getId()).open());
    }

    /** The weakest chapters first (one name counts once), then the review, then the mistakes; empty = nothing to do. */
    static List<TipDto> tips(List<Level> levels, int reviewLeft, int openMistakes) {
        List<TipDto> tips = new ArrayList<>();
        Set<String> named = new HashSet<>();
        levels.stream()
                .filter(l -> l.percent() != null && l.questions() >= MIN_QUESTIONS && l.percent() < GOOD_FROM)
                .sorted(Comparator.comparing(Level::percent))
                .filter(l -> named.add(l.title()))
                .limit(MAX_CHAPTERS)
                .forEach(l -> tips.add(new TipDto(l.title() + ", " + l.percent() + "%", l.percent() < LOW_UNDER
                        ? "Recitiți împreună lecția, apoi lucrați două-trei exerciții ușoare. Cere-i copilului să-ți explice "
                          + "fiecare pas cu voce tare: unde se oprește, acolo e de recitit."
                        : "Copilul știe o parte. Roagă-l să rezolve trei exerciții din capitol fără ajutor și întreabă-l la "
                          + "care a ezitat; doar pe acela reluați-l.")));
        if (reviewLeft > 0) {
            tips.add(new TipDto("Recapitularea de azi: " + RoCount.of(reviewLeft, "întrebare", "întrebări"),
                    "Durează câteva minute. O găsește la „Exersez”, „Recapitulare”. Puțin în fiecare zi ajută mai "
                            + "mult decât mult o dată pe săptămână."));
        }
        if (openMistakes > 0) {
            tips.add(new TipDto("Caietul de greșeli: " + openMistakes + " de lucrat",
                    "Alegeți una singură pe seară. Copilul o rezolvă din nou și îți spune ce greșise prima dată."));
        }
        return tips;
    }
}
