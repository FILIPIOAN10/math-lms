package ro.mathlms.gamification;

import org.springframework.stereotype.Component;
import ro.mathlms.quiz.AttemptMode;
import ro.mathlms.quiz.GradedListener;
import ro.mathlms.quiz.Quiz;
import ro.mathlms.quiz.QuizAttempt;
import ro.mathlms.quiz.QuizAttemptRepository;
import ro.mathlms.quiz.QuizItem;
import ro.mathlms.quiz.QuizItemRepository;

import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * The badges a grade can earn, in the grading transaction: every point of a test (PERFECT_TEST), the first EN mock
 * graded (FIRST_MOCK: a test with SUBIECTUL I, II and III), a "Test asemănător" done better, in percent, than the
 * paper it was made from (COMEBACK). Practice attempts earn nothing.
 */
@Component
public class GradeBadges implements GradedListener {

    private static final Pattern SUBIECTUL = Pattern.compile("^subiectul\\s+(?:al\\s+)?(i{1,3})\\b", Pattern.CASE_INSENSITIVE);

    private final BadgeService badges;
    private final QuizItemRepository itemRepository;
    private final QuizAttemptRepository attemptRepository;

    public GradeBadges(BadgeService badges, QuizItemRepository itemRepository, QuizAttemptRepository attemptRepository) {
        this.badges = badges;
        this.itemRepository = itemRepository;
        this.attemptRepository = attemptRepository;
    }

    @Override
    public void attemptGraded(QuizAttempt attempt) {
        if (attempt.getMode() != AttemptMode.TEST || attempt.getScore() == null) {
            return;
        }
        Quiz quiz = attempt.getQuiz();
        List<QuizItem> items = itemRepository.findByQuizIdOrderByPosition(quiz.getId());
        int max = items.stream().mapToInt(QuizItem::getPoints).sum();
        if (max > 0 && attempt.getScore() >= max) {
            badges.award(attempt.getStudent(), BadgeCode.PERFECT_TEST, null, quiz.getTitle());
        }
        if (isMock(items)) {
            badges.award(attempt.getStudent(), BadgeCode.FIRST_MOCK, null, quiz.getTitle());
        }
        if (quiz.getFollowUpOfAttemptId() != null && max > 0) {
            attemptRepository.findById(quiz.getFollowUpOfAttemptId())
                    .filter(source -> source.getScore() != null)
                    .ifPresent(source -> {
                        int sourceMax = itemRepository.findByQuizIdOrderByPosition(source.getQuiz().getId()).stream()
                                .mapToInt(QuizItem::getPoints).sum();
                        // score / max > source / sourceMax, without fractions
                        if (sourceMax > 0 && (long) attempt.getScore() * sourceMax > (long) source.getScore() * max) {
                            badges.award(attempt.getStudent(), BadgeCode.COMEBACK, null, quiz.getTitle());
                        }
                    });
        }
    }

    /** An EN mock: its questions sit under all three headings, SUBIECTUL I, II and III. */
    static boolean isMock(List<QuizItem> items) {
        Set<String> parts = items.stream()
                .map(QuizItem::getSection)
                .filter(s -> s != null)
                .map(s -> SUBIECTUL.matcher(s.strip()))
                .filter(Matcher::find)
                .map(m -> m.group(1).toUpperCase(Locale.ROOT))
                .collect(Collectors.toSet());
        return parts.containsAll(Set.of("I", "II", "III"));
    }
}
