package ro.mathlms.followup;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.followup.FollowUpDtos.ComparisonDto;
import ro.mathlms.followup.FollowUpDtos.FollowUpTestDto;
import ro.mathlms.followup.FollowUpDtos.PairDto;
import ro.mathlms.followup.FollowUpDtos.PairedPaperDto;
import ro.mathlms.quiz.ItemResponse;
import ro.mathlms.quiz.ItemResponseRepository;
import ro.mathlms.quiz.QuestionNumbers;
import ro.mathlms.quiz.Quiz;
import ro.mathlms.quiz.QuizAttempt;
import ro.mathlms.quiz.QuizAttemptRepository;
import ro.mathlms.quiz.QuizAttemptStatus;
import ro.mathlms.quiz.QuizItem;
import ro.mathlms.quiz.QuizItemRepository;
import ro.mathlms.quiz.QuizNotFoundException;
import ro.mathlms.quiz.QuizRepository;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * „Test asemănător”, after the student wrote it: each of its questions next to the question of the old paper it stood
 * in for (V85), points then and now - full points now means the explanation stuck. Read from the papers as they are:
 * a grade corrected later shows corrected. Nothing is stored.
 */
@Service
public class FollowUpComparisonService {

    private final QuizAttemptRepository attemptRepository;
    private final QuizRepository quizRepository;
    private final QuizItemRepository itemRepository;
    private final ItemResponseRepository responseRepository;

    public FollowUpComparisonService(QuizAttemptRepository attemptRepository, QuizRepository quizRepository,
                                     QuizItemRepository itemRepository, ItemResponseRepository responseRepository) {
        this.attemptRepository = attemptRepository;
        this.quizRepository = quizRepository;
        this.itemRepository = itemRepository;
        this.responseRepository = responseRepository;
    }

    @Transactional(readOnly = true)
    public ComparisonDto compare(Long attemptId) {
        QuizAttempt attempt = attemptRepository.findById(attemptId)
                .orElseThrow(() -> new QuizNotFoundException("QuizAttempt", attemptId));
        PairedPaperDto followsUp = null;
        Long originalId = attempt.getQuiz().getFollowUpOfAttemptId();
        if (originalId != null && attempt.getStatus() != QuizAttemptStatus.IN_PROGRESS) {
            followsUp = attemptRepository.findById(originalId).map(original -> {
                List<PairDto> pairs = pairs(original, attempt);
                return new PairedPaperDto(original.getId(), original.getQuiz().getTitle(), pairs, understood(pairs),
                        pairs.size());
            }).orElse(null);
        }
        List<Quiz> made = quizRepository.findByFollowUpOfAttemptIdOrderByIdAsc(attemptId);
        List<QuizAttempt> papers = made.isEmpty() ? List.of()
                : attemptRepository.findByStudentIdOrderByStartedAtDesc(attempt.getStudent().getId());
        List<FollowUpTestDto> followUps = new ArrayList<>();
        for (Quiz quiz : made) {
            QuizAttempt latest = papers.stream()
                    .filter(p -> p.getQuiz().getId().equals(quiz.getId()) && p.getStatus() != QuizAttemptStatus.IN_PROGRESS)
                    .findFirst().orElse(null);
            if (latest == null) {
                long paired = itemRepository.findByQuizIdOrderByPosition(quiz.getId()).stream()
                        .filter(i -> i.getFollowUpOfItemId() != null).count();
                followUps.add(new FollowUpTestDto(quiz.getId(), quiz.getTitle(), null, null, 0, (int) paired));
            } else {
                List<PairDto> pairs = pairs(attempt, latest);
                followUps.add(new FollowUpTestDto(quiz.getId(), quiz.getTitle(), latest.getId(), latest.getStatus(),
                        understood(pairs), pairs.size()));
            }
        }
        return new ComparisonDto(followsUp, followUps);
    }

    /** The new paper's questions that stand in for one of the old paper's, in the new paper's order. */
    private List<PairDto> pairs(QuizAttempt original, QuizAttempt followUp) {
        List<QuizItem> oldItems = itemRepository.findByQuizIdOrderByPosition(original.getQuiz().getId());
        Map<Long, QuizItem> oldById = oldItems.stream().collect(Collectors.toMap(QuizItem::getId, Function.identity()));
        Map<Long, String> oldNumbers = QuestionNumbers.of(oldItems);
        List<QuizItem> newItems = itemRepository.findByQuizIdOrderByPosition(followUp.getQuiz().getId());
        Map<Long, String> newNumbers = QuestionNumbers.of(newItems);
        Map<Long, ItemResponse> before = responses(original);
        Map<Long, ItemResponse> now = responses(followUp);
        boolean finished = followUp.getStatus() == QuizAttemptStatus.GRADED;
        List<PairDto> pairs = new ArrayList<>();
        for (QuizItem item : newItems) {
            QuizItem old = item.getFollowUpOfItemId() == null ? null : oldById.get(item.getFollowUpOfItemId());
            if (old == null) {
                continue;
            }
            ItemResponse then = before.get(old.getId());
            ItemResponse answer = now.get(item.getId());
            // Left blank on a graded paper is 0; on one still being graded, an answer without points is not marked yet.
            Integer newAwarded = answer == null ? (finished ? 0 : null) : answer.getAwardedPoints();
            pairs.add(new PairDto(oldNumbers.get(old.getId()), old.getStatement(),
                    then == null || then.getAwardedPoints() == null ? 0 : then.getAwardedPoints(), old.getPoints(),
                    newNumbers.get(item.getId()), newAwarded, item.getPoints()));
        }
        return pairs;
    }

    private Map<Long, ItemResponse> responses(QuizAttempt attempt) {
        return responseRepository.findByAttemptId(attempt.getId()).stream()
                .collect(Collectors.toMap(r -> r.getItem().getId(), Function.identity()));
    }

    /** Pairs with full points on the new paper. */
    private static int understood(List<PairDto> pairs) {
        return (int) pairs.stream().filter(p -> p.newPoints() > 0 && Objects.equals(p.newAwarded(), p.newPoints())).count();
    }
}
