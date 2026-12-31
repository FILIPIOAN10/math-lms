package ro.mathlms.quiz;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.enchapter.EnChapter;
import ro.mathlms.quiz.StudentFocus.ItemInfo;
import ro.mathlms.quiz.StudentFocus.Paper;
import ro.mathlms.quiz.StudentFocus.PartInfo;
import ro.mathlms.quiz.StudentFocus.Topic;
import ro.mathlms.quiz.StudentFocusDtos.QuizStudentsDto;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * „Pe elevi" on a test's statistics: each student's paper that counts, with what they should work on
 * ({@link StudentFocus}). A few queries for the whole test - never one per student. The chapter of a question, or of one
 * of its requirements, is its EN chapter (chosen or automatic, as everywhere else), else its textbook chapter.
 */
@Service
public class QuizStudentsService {

    private final QuizRepository quizRepository;
    private final QuizItemRepository itemRepository;
    private final QuizAttemptRepository attemptRepository;
    private final ItemResponseRepository responseRepository;
    private final QuizItemPartRepository partRepository;
    private final EnChapterLinks links;

    public QuizStudentsService(QuizRepository quizRepository, QuizItemRepository itemRepository,
                               QuizAttemptRepository attemptRepository, ItemResponseRepository responseRepository,
                               QuizItemPartRepository partRepository, EnChapterLinks links) {
        this.quizRepository = quizRepository;
        this.itemRepository = itemRepository;
        this.attemptRepository = attemptRepository;
        this.responseRepository = responseRepository;
        this.partRepository = partRepository;
        this.links = links;
    }

    @Transactional(readOnly = true)
    public QuizStudentsDto forQuiz(Long quizId) {
        if (!quizRepository.existsById(quizId)) {
            throw new QuizNotFoundException("Quiz", quizId);
        }
        List<QuizItem> items = itemRepository.findByQuizIdOrderByPosition(quizId);
        EnChapterLinks.Resolved resolved = links.resolve(items);
        Map<Long, String> numbers = QuestionNumbers.of(items);
        List<Long> problems = items.stream().filter(i -> i.getType() == QuizItemType.OPEN).map(QuizItem::getId).toList();
        Map<Long, List<QuizItemPart>> parts = problems.isEmpty() ? Map.of()
                : partRepository.findByItemIdInOrderByItemIdAscPositionAsc(problems).stream()
                        .collect(Collectors.groupingBy(p -> p.getItem().getId()));
        List<ItemInfo> infos = items.stream()
                .map(i -> new ItemInfo(i.getId(), numbers.getOrDefault(i.getId(), String.valueOf(i.getPosition())),
                        i.getPoints(), topicOf(resolved.itemChapter(i), i),
                        parts.getOrDefault(i.getId(), List.of()).stream()
                                .map(p -> new PartInfo(p.getId(), p.label(), p.getPoints(),
                                        topicOf(resolved.partChapter(p), i)))
                                .toList()))
                .toList();

        List<QuizAttemptRepository.CountedPaperRow> rows = attemptRepository.findCountedPapers(quizId);
        List<Long> attemptIds = rows.stream().map(QuizAttemptRepository.CountedPaperRow::getAttemptId).toList();
        Map<Long, Map<Long, Integer>> awarded = new HashMap<>();
        if (!attemptIds.isEmpty()) {
            for (AwardedPoints a : responseRepository.findAwardedByAttemptIds(attemptIds)) {
                if (a.points() != null) {
                    awarded.computeIfAbsent(a.attemptId(), k -> new HashMap<>()).put(a.itemId(), a.points());
                }
            }
        }
        Map<Long, Map<Long, Integer>> partPoints = attemptIds.isEmpty() || parts.isEmpty() ? Map.of()
                : responseRepository.findPartPointsByAttemptIds(attemptIds).stream()
                        .collect(Collectors.groupingBy(PartPoints::attemptId,
                                Collectors.toMap(PartPoints::partId, PartPoints::points)));
        List<Paper> papers = rows.stream()
                .map(r -> new Paper(r.getStudentId(), r.getFullName(), r.getAttemptId(), r.getScore(),
                        awarded.getOrDefault(r.getAttemptId(), Map.of()),
                        partPoints.getOrDefault(r.getAttemptId(), Map.of()), r.getParentSeenAt()))
                .toList();
        return StudentFocus.build(quizId, infos, papers);
    }

    /** {@code en} = the EN chapter of the question or of one of its requirements; without one, the textbook chapter. */
    private static Topic topicOf(EnChapter en, QuizItem item) {
        if (en != null) {
            return new Topic(en.getId(), en.getCode(), en.getTitle());
        }
        return item.getChapter() == null ? null : new Topic(null, null, item.getChapter().getTitle());
    }
}
