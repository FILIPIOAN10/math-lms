package ro.mathlms.review;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.content.ContentNotFoundException;
import ro.mathlms.enchapter.EnChapter;
import ro.mathlms.enchapter.EnChapterNotFoundException;
import ro.mathlms.enchapter.EnChapterRepository;
import ro.mathlms.quiz.AnswerKeys;
import ro.mathlms.quiz.EnChapterLinks;
import ro.mathlms.quiz.ItemResponse;
import ro.mathlms.quiz.ItemResponseRepository;
import ro.mathlms.quiz.QuizAttempt;
import ro.mathlms.quiz.QuizAttemptRepository;
import ro.mathlms.quiz.QuizAttemptService;
import ro.mathlms.quiz.QuizItem;
import ro.mathlms.quiz.QuizItemRepository;
import ro.mathlms.quiz.QuizItemType;
import ro.mathlms.quiz.QuizOption;
import ro.mathlms.quiz.QuizItemHintRepository;
import ro.mathlms.quiz.QuizOptionRepository;
import ro.mathlms.quiz.QuizRepository;
import ro.mathlms.review.ReviewDtos.ChapterPracticeDto;
import ro.mathlms.review.ReviewDtos.ChapterPracticeResultDto;
import ro.mathlms.review.ReviewDtos.ReviewQuestionDto;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.BiConsumer;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * Practise one EN chapter from its page (Khan-style "practice this unit"): up to {@value #SIZE} grile linked to the
 * chapter (or to one of its sub-chapters), the ones the student got wrong last time first, then the ones they never
 * answered, then the rest. Each answer is checked at once, with the solution.
 * <p>
 * The pool is only questions whose answers the student may already see: a test they handed in and cannot hand in again
 * (its result page shows them, see {@link AnswerKeys}) or a test the teacher opened for practice. So it never gives away
 * a test still to be written - nor one with a retake left. Nothing is
 * stored: the answers do not move the daily review's boxes nor the grades, they only tell the student how they stand.
 */
@Service
public class ChapterPracticeService {

    public static final int SIZE = 5;

    private final UserRepository userRepository;
    private final ro.mathlms.mistakes.MistakeNotebookService mistakes;
    private final EnChapterRepository chapterRepository;
    private final QuizAttemptRepository attemptRepository;
    private final QuizItemRepository itemRepository;
    private final QuizOptionRepository optionRepository;
    private final PracticeQuestions practiceQuestions;
    private final ItemResponseRepository responseRepository;
    private final ReviewAnswerRepository reviewAnswerRepository;
    private final EnChapterLinks enChapterLinks;
    private final PracticePool practicePool;
    private final ChapterPracticeLog practiceLog;

    public ChapterPracticeService(UserRepository userRepository, EnChapterRepository chapterRepository,
                                  QuizAttemptService quizAttemptService, QuizAttemptRepository attemptRepository,
                                  QuizItemRepository itemRepository, QuizOptionRepository optionRepository,
                                  ItemResponseRepository responseRepository, ReviewAnswerRepository reviewAnswerRepository,
                                  EnChapterLinks enChapterLinks, QuizRepository quizRepository,
                                  QuizItemHintRepository hintRepository,
                                  ro.mathlms.mistakes.MistakeNotebookService mistakes, ChapterPracticeLog practiceLog) {
        this.mistakes = mistakes;
        this.practiceLog = practiceLog;
        this.practiceQuestions = new PracticeQuestions(optionRepository, hintRepository);
        this.userRepository = userRepository;
        this.chapterRepository = chapterRepository;
        this.attemptRepository = attemptRepository;
        this.itemRepository = itemRepository;
        this.optionRepository = optionRepository;
        this.responseRepository = responseRepository;
        this.reviewAnswerRepository = reviewAnswerRepository;
        this.enChapterLinks = enChapterLinks;
        this.practicePool = new PracticePool(quizAttemptService, quizRepository);
    }

    /**
     * One round: five of the chapter's grile, the ones wrong last time first. {@code round} (0 = the first of a visit)
     * moves on by five each time and starts over past the end, so the study plan's second round is not the same five.
     */
    @Transactional(readOnly = true)
    public ChapterPracticeDto practice(String studentEmail, Long chapterId, int round) {
        User student = requireStudent(studentEmail);
        EnChapter chapter = requireChapter(chapterId);
        List<QuizAttempt> attempts = attemptRepository.findByStudentIdOrderByStartedAtDesc(student.getId());
        List<QuizItem> pool = pool(student, chapter, attempts, null);
        Map<Long, Boolean> lastVerdict = lastVerdicts(student, pool, attempts);
        List<QuizItem> ordered = pool.stream()
                .sorted(Comparator.comparingInt((QuizItem i) -> rank(lastVerdict.get(i.getId())))
                        .thenComparing(i -> i.getQuiz().getId())
                        .thenComparingInt(QuizItem::getPosition))
                .toList();
        int from = ordered.isEmpty() ? 0 : Math.floorMod((long) round * SIZE, ordered.size());
        List<ReviewQuestionDto> questions = practiceQuestions.of(Stream.concat(
                        ordered.subList(from, ordered.size()).stream(), ordered.subList(0, from).stream())
                .limit(SIZE)
                .toList(), item -> 0);
        return new ChapterPracticeDto(chapter.getId(), chapter.getCode(), chapter.getTitle(), pool.size(), questions);
    }

    /** Checks one answer; a question that is not in this chapter's practice for this student is a 409. */
    @Transactional
    public ChapterPracticeResultDto answer(String studentEmail, Long chapterId, Long itemId, Long optionId) {
        User student = requireStudent(studentEmail);
        EnChapter chapter = requireChapter(chapterId);
        List<QuizAttempt> attempts = attemptRepository.findByStudentIdOrderByStartedAtDesc(student.getId());
        // Only the question's own test is checked, not the chapter's whole pool rebuilt for every answer.
        Long quizId = itemRepository.findById(itemId).map(i -> i.getQuiz().getId()).orElse(null);
        QuizItem item = (quizId == null ? List.<QuizItem>of() : pool(student, chapter, attempts, quizId)).stream()
                .filter(i -> i.getId().equals(itemId)).findFirst()
                .orElseThrow(() -> new InvalidReviewException("Întrebarea nu face parte din exersarea acestui capitol."));
        List<QuizOption> options = optionRepository.findByItemIdOrderByPosition(itemId);
        QuizOption chosen = options.stream().filter(o -> o.getId().equals(optionId)).findFirst()
                .orElseThrow(() -> new InvalidReviewException("Varianta nu aparține acestei întrebări."));
        Long correctOptionId = options.stream().filter(QuizOption::isCorrect).map(QuizOption::getId).findFirst().orElse(null);
        // The mistake notebook (6.1): a practice answer moves it like any other.
        if (chosen.isCorrect()) {
            mistakes.recordCorrect(student.getId(), item.getId());
        } else {
            mistakes.recordWrong(student.getId(), item.getId(), ro.mathlms.mistakes.MistakeSource.PRACTICE, null);
        }
        // The study plan ticks a practice or a mini test on these (audit L5).
        practiceLog.record(student.getId(), chapter.getId(), item.getId(), chosen.isCorrect());
        return new ChapterPracticeResultDto(chosen.isCorrect(), correctOptionId, item.getSolution(),
                chosen.isCorrect() ? null : chosen.getMistake(), item.getVideoId());
    }

    /**
     * The study plan's practice step (audit L5): the rounds it asks were answered here during the last visit. The page
     * counts them in the browser, so its tick stands only on answers the server checked.
     */
    @Transactional(readOnly = true)
    public boolean practiceDone(User student, Long chapterId) {
        return PracticeEvidence.practiceDone(available(student, chapterId), practiceLog.lately(student.getId(), chapterId));
    }

    /** The plan's mini test (audit L5): the last round answered here has at least 4 in 5 right. */
    @Transactional(readOnly = true)
    public boolean miniTestPassed(User student, Long chapterId) {
        return PracticeEvidence.miniTestPassed(available(student, chapterId),
                practiceLog.lately(student.getId(), chapterId));
    }

    /** The grile the chapter's rounds are drawn from for the student: how many sets a round's size. */
    private int available(User student, Long chapterId) {
        return practiceCounts(student).getOrDefault(chapterId, 0);
    }

    /** Wrong last time first (0), never answered (1), right last time (2). */
    private static int rank(Boolean lastCorrect) {
        return lastCorrect == null ? 1 : lastCorrect ? 2 : 0;
    }

    /**
     * The grile of the chapter the student may practise: from published tests they can see, which allow practice or
     * which they handed in and cannot hand in again - never one with a test of theirs still running on it.
     * {@code onlyQuizId}: just that test's grile (checking one answer), null = every test.
     */
    private List<QuizItem> pool(User student, EnChapter chapter, List<QuizAttempt> attempts, Long onlyQuizId) {
        List<QuizItem> pool = new ArrayList<>();
        forEachGrila(student, attempts, onlyQuizId, (item, linked) -> {
            if (linked.getId().equals(chapter.getId()) || Objects.equals(linked.getParentId(), chapter.getId())) {
                pool.add(item);
            }
        });
        return pool;
    }

    /**
     * How many grile each chapter has for the student to practise, the same pool as {@link #practice} counted for every
     * chapter in one pass (a sub-chapter's grile count for its parent too). The study plan leaves out a practice step
     * there is nothing for; a chapter missing from the map has none.
     */
    @Transactional(readOnly = true)
    public Map<Long, Integer> practiceCounts(User student) {
        Map<Long, Integer> counts = new HashMap<>();
        forEachGrila(student, attemptRepository.findByStudentIdOrderByStartedAtDesc(student.getId()), null, (item, linked) -> {
            counts.merge(linked.getId(), 1, Integer::sum);
            if (linked.getParentId() != null) {
                counts.merge(linked.getParentId(), 1, Integer::sum);
            }
        });
        return counts;
    }

    /** Every grilă of the tests the student may practise from that is linked to a chapter, with that chapter. */
    private void forEachGrila(User student, List<QuizAttempt> attempts, Long onlyQuizId,
                              BiConsumer<QuizItem, EnChapter> each) {
        Set<Long> quizIds = practicePool.quizIds(student, attempts, onlyQuizId);
        if (quizIds.isEmpty()) {
            return;
        }
        List<QuizItem> all = itemRepository.findByQuizIdIn(quizIds);
        Set<QuizItem> once = Set.copyOf(QuizItem.once(all)); // one asked again in a later homework is not two questions
        Map<Long, List<QuizItem>> byQuiz = all.stream().collect(Collectors.groupingBy(i -> i.getQuiz().getId()));
        EnChapterLinks.Snapshot links = enChapterLinks.snapshot();
        for (List<QuizItem> items : byQuiz.values()) {
            List<QuizItem> ordered = items.stream().sorted(Comparator.comparingInt(QuizItem::getPosition)).toList();
            EnChapterLinks.Resolved resolved = links.resolve(ordered); // the numbering needs every question of the quiz
            for (QuizItem item : ordered) {
                if (item.getType() != QuizItemType.SINGLE_CHOICE) continue; // checked at once only when it is a grilă
                if (!once.contains(item)) continue;
                EnChapter linked = resolved.itemChapter(item);
                if (linked != null) {
                    each.accept(item, linked);
                }
            }
        }
    }

    /** Whether the student's latest answer to each question (test, practice or daily review) was right. */
    private Map<Long, Boolean> lastVerdicts(User student, List<QuizItem> pool, List<QuizAttempt> attempts) {
        Set<Long> itemIds = pool.stream().map(QuizItem::getId).collect(Collectors.toSet());
        Map<Long, Instant> when = new HashMap<>();
        Map<Long, Boolean> verdict = new HashMap<>();
        if (itemIds.isEmpty()) {
            return verdict;
        }
        Map<Long, QuizAttempt> byId = attempts.stream().collect(Collectors.toMap(QuizAttempt::getId, a -> a));
        if (!byId.isEmpty()) {
            for (ItemResponse r : responseRepository.findByAttemptIdIn(byId.keySet())) {
                if (!itemIds.contains(r.getItem().getId()) || r.getCorrect() == null) continue;
                QuizAttempt a = byId.get(r.getAttempt().getId());
                keepLatest(when, verdict, r.getItem().getId(), a.getStartedAt(), r.getCorrect());
            }
        }
        for (ReviewAnswer answer : reviewAnswerRepository.findByStudentIdIn(List.of(student.getId()))) {
            if (itemIds.contains(answer.getItem().getId())) {
                keepLatest(when, verdict, answer.getItem().getId(), answer.getAnsweredAt(), answer.isCorrect());
            }
        }
        return verdict;
    }

    private static void keepLatest(Map<Long, Instant> when, Map<Long, Boolean> verdict, Long itemId, Instant at,
                                   boolean correct) {
        Instant seen = when.get(itemId);
        if (seen == null || at.isAfter(seen)) {
            when.put(itemId, at);
            verdict.put(itemId, correct);
        }
    }

    private EnChapter requireChapter(Long chapterId) {
        return chapterRepository.findById(chapterId)
                .orElseThrow(() -> new EnChapterNotFoundException("EnChapter", chapterId));
    }

    private User requireStudent(String email) {
        return userRepository.findByEmail(email)
                .filter(u -> u.getRole() == Role.STUDENT)
                .orElseThrow(() -> new ContentNotFoundException("Nu există un elev cu acest cont."));
    }
}
