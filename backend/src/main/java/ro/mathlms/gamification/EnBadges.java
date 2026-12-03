package ro.mathlms.gamification;

import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.mastery.EnMasteryService;
import ro.mathlms.mastery.EnMasteryService.EnChapterMasteryDto;
import ro.mathlms.mastery.EnPrediction;
import ro.mathlms.mastery.EnPredictionCalculator;
import ro.mathlms.mastery.EnPredictionService;
import ro.mathlms.studyplan.EnGoalService;
import ro.mathlms.user.User;

import java.util.List;
import java.util.Locale;

/**
 * The EN badges, checked each night with the estimate (EnPredictionSnapshotJob): an EN chapter at 80% or more over at
 * least {@value #MIN_QUESTIONS} questions (once per chapter), and the estimated grade reaching the student's target.
 */
@Component
public class EnBadges {

    static final int MASTERED_PERCENT = 80;
    static final int MIN_QUESTIONS = 5;

    private final BadgeService badges;
    private final EnMasteryService masteryService;
    private final EnPredictionService predictionService;
    private final EnGoalService goalService;

    public EnBadges(BadgeService badges, EnMasteryService masteryService, EnPredictionService predictionService,
                    EnGoalService goalService) {
        this.badges = badges;
        this.masteryService = masteryService;
        this.predictionService = predictionService;
        this.goalService = goalService;
    }

    /** How many badges were new. */
    @Transactional
    public int check(User student) {
        int awarded = 0;
        List<EnChapterMasteryDto> chapters = masteryService.forStudent(student);
        for (EnChapterMasteryDto c : chapters) {
            if (c.percent() != null && c.percent() >= MASTERED_PERCENT && c.questions() >= MIN_QUESTIONS
                    && badges.award(student, BadgeCode.CHAPTER_MASTERED, String.valueOf(c.chapterId()), c.title())) {
                awarded++;
            }
        }
        EnPrediction p = EnPredictionCalculator.predict(chapters, predictionService.examPoints());
        var goal = goalService.goal(student.getId());
        if (p.available() && p.grade() != null && goal.isPresent() && p.grade() >= goal.get().target()
                && badges.award(student, BadgeCode.GOAL_REACHED, null,
                String.format(Locale.ROOT, "Nota estimată %.2f, ținta %.2f", p.grade(), goal.get().target()))) {
            awarded++;
        }
        return awarded;
    }
}
