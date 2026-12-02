package ro.mathlms.quiz;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.enchapter.EnChapter;
import ro.mathlms.quiz.StudentFocus.ItemInfo;
import ro.mathlms.quiz.StudentFocus.Paper;
import ro.mathlms.quiz.StudentFocus.Topic;
import ro.mathlms.quiz.StudentFocusDtos.QuizStudentsDto;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * „Pe elevi" on a test's statistics: each student's paper that counts, with what they should work on
 * ({@link StudentFocus}). Three queries for the whole test - never one per student. A question's chapter is its EN
 * chapter (chosen or automatic, as everywhere else), else its textbook chapter.
 */
@Service
public class QuizStudentsService {

    private final QuizRepository quizRepository;
    private final QuizItemRepository itemRepository;
    private final QuizAttemptRepository attemptRepository;
    private final ItemResponseRepository responseRepository;
    private final EnChapterLinks links;

    public QuizStudentsService(QuizRepository quizRepository, QuizItemRepository itemRepository,
                               QuizAttemptRepository attemptRepository, ItemResponseRepository responseRepository,
                               EnChapterLinks links) {
        this.quizRepository = quizRepository;
        this.itemRepository = itemRepository;
        this.attemptRepository = attemptRepository;
        this.responseRepository = responseRepository;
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
        List<ItemInfo> infos = items.stream()
                .map(i -> new ItemInfo(i.getId(), numbers.getOrDefault(i.getId(), String.valueOf(i.getPosition())),
                        i.getPoints(), topicOf(resolved, i)))
                .toList();

        List<QuizAttemptRepository.CountedPaperRow> rows = attemptRepository.findCountedPapers(quizId);
        Map<Long, Map<Long, Integer>> awarded = new HashMap<>();
        if (!rows.isEmpty()) {
            for (AwardedPoints a : responseRepository.findAwardedByAttemptIds(
                    rows.stream().map(QuizAttemptRepository.CountedPaperRow::getAttemptId).toList())) {
                if (a.points() != null) {
                    awarded.computeIfAbsent(a.attemptId(), k -> new HashMap<>()).put(a.itemId(), a.points());
                }
            }
        }
        List<Paper> papers = rows.stream()
                .map(r -> new Paper(r.getStudentId(), r.getFullName(), r.getAttemptId(), r.getScore(),
                        awarded.getOrDefault(r.getAttemptId(), Map.of())))
                .toList();
        return StudentFocus.build(quizId, infos, papers);
    }

    private static Topic topicOf(EnChapterLinks.Resolved resolved, QuizItem item) {
        EnChapter en = resolved.itemChapter(item);
        if (en != null) {
            return new Topic(en.getId(), en.getCode(), en.getTitle());
        }
        return item.getChapter() == null ? null : new Topic(null, null, item.getChapter().getTitle());
    }
}
