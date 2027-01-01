package ro.mathlms.corrections;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.corrections.CorrectionDtos.CorrectionItemDto;
import ro.mathlms.corrections.CorrectionDtos.CorrectionRequest;
import ro.mathlms.corrections.CorrectionDtos.CorrectionResultDto;
import ro.mathlms.corrections.CorrectionDtos.CorrectionsDto;
import ro.mathlms.corrections.CorrectionDtos.OptionDto;
import ro.mathlms.quiz.AnswerKeys;
import ro.mathlms.quiz.AttemptOrder;
import ro.mathlms.quiz.InvalidQuizException;
import ro.mathlms.quiz.ItemResponse;
import ro.mathlms.quiz.ItemResponseRepository;
import ro.mathlms.quiz.NumericAnswer;
import ro.mathlms.quiz.QuizAttempt;
import ro.mathlms.quiz.QuizAttemptRepository;
import ro.mathlms.quiz.QuizItem;
import ro.mathlms.quiz.QuizItemRepository;
import ro.mathlms.quiz.QuizItemType;
import ro.mathlms.quiz.QuizNotFoundException;
import ro.mathlms.quiz.QuizOption;
import ro.mathlms.quiz.QuizOptionRepository;
import ro.mathlms.quiz.QuizRepository;

import java.time.Clock;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * „Corectează-ți greșelile": on a test with the switch on, the student gets one try at each grilă or number they got
 * wrong or left blank, and a right answer earns half of the points lost, rounded down. The grade itself never moves: the
 * points are kept next to the answer ({@link ItemResponse#getCorrectedPoints()}) and shown as a second value.
 * <p>
 * Only the paper that counts (the highest grade), once it has its final grade and no new attempt is open. {@link AnswerKeys}
 * decides that, and keeps the answers of these questions hidden everywhere until the try is spent.
 */
@Service
public class CorrectionService {

    private final QuizAttemptRepository attemptRepository;
    private final ItemResponseRepository responseRepository;
    private final QuizItemRepository itemRepository;
    private final QuizOptionRepository optionRepository;
    private final AnswerKeys answerKeys;
    private final Clock clock;

    public CorrectionService(QuizAttemptRepository attemptRepository, ItemResponseRepository responseRepository,
                             QuizItemRepository itemRepository, QuizOptionRepository optionRepository,
                             QuizRepository quizRepository, Clock clock) {
        this.attemptRepository = attemptRepository;
        this.responseRepository = responseRepository;
        this.itemRepository = itemRepository;
        this.optionRepository = optionRepository;
        this.answerKeys = new AnswerKeys(quizRepository);
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public CorrectionsDto open(Long attemptId, String studentEmail) {
        QuizAttempt attempt = own(attemptRepository.findById(attemptId).orElse(null), attemptId, studentEmail);
        Set<Long> open = openOf(attempt);
        if (open.isEmpty()) {
            return new CorrectionsDto(attemptId, List.of());
        }
        List<QuizItem> items = AttemptOrder.items(attempt, itemRepository.findByQuizIdOrderByPosition(attempt.getQuiz().getId()))
                .stream().filter(item -> open.contains(item.getId())).toList();
        Map<Long, List<QuizOption>> options = optionRepository
                .findByItemIdInOrderByItemIdAscPositionAsc(items.stream().map(QuizItem::getId).toList()).stream()
                .collect(Collectors.groupingBy(o -> o.getItem().getId()));
        Map<Long, ItemResponse> responses = responseRepository.findByAttemptId(attemptId).stream()
                .collect(Collectors.toMap(r -> r.getItem().getId(), Function.identity()));
        return new CorrectionsDto(attemptId, items.stream().map(item -> {
            ItemResponse response = responses.get(item.getId());
            QuizOption selected = response == null ? null : response.getSelectedOption();
            return new CorrectionItemDto(item.getId(), item.getType(), item.getSection(), item.getStatement(),
                    item.getImageKey(), worth(item, response),
                    AttemptOrder.options(attempt, item.getId(), options.getOrDefault(item.getId(), List.of())).stream()
                            .map(o -> new OptionDto(o.getId(), o.getText())).toList(),
                    selected == null ? null : selected.getId(), response == null ? null : response.getNumericAnswer());
        }).toList());
    }

    /** The one try at one question. The paper is locked meanwhile: two taps, or two devices, spend it once. */
    @Transactional
    public CorrectionResultDto correct(Long attemptId, Long itemId, CorrectionRequest request, String studentEmail) {
        QuizAttempt attempt = own(attemptRepository.findByIdForUpdate(attemptId).orElse(null), attemptId, studentEmail);
        QuizItem item = itemRepository.findById(itemId)
                .filter(i -> Objects.equals(i.getQuiz().getId(), attempt.getQuiz().getId()))
                .orElseThrow(() -> new QuizNotFoundException("QuizItem", itemId));
        Set<Long> open = new HashSet<>(openOf(attempt));
        if (!open.remove(itemId)) {
            throw new CorrectionException("Întrebarea asta nu se mai poate corecta.");
        }
        QuizOption right = null;
        boolean correct;
        if (item.getType() == QuizItemType.SINGLE_CHOICE) {
            List<QuizOption> options = optionRepository.findByItemIdOrderByPosition(itemId);
            QuizOption chosen = options.stream().filter(o -> o.getId().equals(request.optionId())).findFirst()
                    .orElseThrow(() -> new InvalidQuizException("Alege una dintre variantele întrebării."));
            right = options.stream().filter(QuizOption::isCorrect).findFirst().orElse(null);
            correct = chosen.isCorrect();
        } else {
            if (NumericAnswer.parse(request.value()).isEmpty()) { // a slip of the finger does not spend the try
                throw new InvalidQuizException("Scrie răspunsul ca număr: 12, 0,5, 1/2 sau 0,(3).");
            }
            correct = NumericAnswer.same(item.getNumericAnswer(), request.value());
        }
        ItemResponse response = responseRepository.findByAttemptIdAndItemId(attemptId, itemId).orElseGet(() -> {
            ItemResponse blank = new ItemResponse(attempt, item);
            blank.gradeAuto(false, 0);
            return blank;
        });
        int points = correct ? worth(item, response) : 0;
        response.recordCorrection(points, clock.instant());
        responseRepository.save(response);
        return new CorrectionResultDto(correct, points, right == null ? null : right.getId(),
                item.getType() == QuizItemType.NUMERIC ? item.getNumericAnswer() : null, item.getSolution(),
                item.getVideoId(), open.size());
    }

    private Set<Long> openOf(QuizAttempt attempt) {
        List<QuizAttempt> atQuiz = attemptRepository.findByStudentIdAndQuizIdIn(attempt.getStudent().getId(),
                List.of(attempt.getQuiz().getId()));
        return answerKeys.correctable(attempt, atQuiz);
    }

    /** Half of the points lost, rounded down. */
    private static int worth(QuizItem item, ItemResponse response) {
        int awarded = response == null || response.getAwardedPoints() == null ? 0 : response.getAwardedPoints();
        return Math.max(0, item.getPoints() - awarded) / 2;
    }

    private static QuizAttempt own(QuizAttempt attempt, Long attemptId, String studentEmail) {
        if (attempt == null || !attempt.getStudent().getEmail().equals(studentEmail)) {
            throw new QuizNotFoundException("QuizAttempt", attemptId);
        }
        return attempt;
    }
}
