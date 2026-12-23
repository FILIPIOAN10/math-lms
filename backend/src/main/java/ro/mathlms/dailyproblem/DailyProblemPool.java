package ro.mathlms.dailyproblem;

import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.dailyproblem.DailyProblemLog.Given;
import ro.mathlms.enchapter.EnChapter;
import ro.mathlms.mistakes.MistakeDtos.SelfGrade;
import ro.mathlms.mistakes.MistakeNotebookService;
import ro.mathlms.quiz.EnChapterLinks;
import ro.mathlms.quiz.QuizAttempt;
import ro.mathlms.quiz.QuizAttemptRepository;
import ro.mathlms.quiz.QuizAttemptService;
import ro.mathlms.quiz.QuizItem;
import ro.mathlms.quiz.QuizItemPart;
import ro.mathlms.quiz.QuizItemPartRepository;
import ro.mathlms.quiz.QuizItemRepository;
import ro.mathlms.quiz.QuizItemRepository.ProblemStatement;
import ro.mathlms.quiz.QuizItemType;
import ro.mathlms.quiz.QuizRepository;
import ro.mathlms.recap.RecapExercise;
import ro.mathlms.recap.RecapExerciseRepository;
import ro.mathlms.recap.RecapReview;
import ro.mathlms.review.PracticePool;
import ro.mathlms.user.User;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeMap;
import java.util.function.Predicate;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * The problems one student may be given as „Problema zilei”, each with a barem to compare with, in the order they come
 * within a chapter:
 * <ol>
 *   <li>those they did not finish, a week after the last try: the mistakes notebook's, then the collection's;</li>
 *   <li>the problems of tests open for practice that they have not started;</li>
 *   <li>the approved exercises of the „Teme recapitulative” collection.</li>
 * </ol>
 * The barem comes with the problem, so a question of a test is offered only when the student may see that test's answers
 * anyway ({@link PracticePool}). An exercise of the collection waits while a test they may still get holds it, a draft
 * for their class included.
 */
@Component
class DailyProblemPool {

    /** One not finished comes back after this long. */
    static final Duration AGAIN_AFTER = Duration.ofDays(7);

    /** A question of a test ({@code itemId}) or an exercise of the collection, and the EN chapter it is about. */
    record Candidate(Long itemId, Long exerciseId, Long chapterId, boolean again) {
    }

    private final QuizAttemptRepository attemptRepository;
    private final QuizRepository quizRepository;
    private final QuizItemRepository itemRepository;
    private final QuizItemPartRepository partRepository;
    private final EnrollmentRepository enrollmentRepository;
    private final RecapExerciseRepository recapRepository;
    private final EnChapterLinks chapterLinks;
    private final MistakeNotebookService mistakes;
    private final PracticePool practicePool;

    DailyProblemPool(QuizAttemptRepository attemptRepository, QuizRepository quizRepository,
                     QuizItemRepository itemRepository, QuizItemPartRepository partRepository,
                     EnrollmentRepository enrollmentRepository, RecapExerciseRepository recapRepository,
                     EnChapterLinks chapterLinks, MistakeNotebookService mistakes, QuizAttemptService attemptService) {
        this.attemptRepository = attemptRepository;
        this.quizRepository = quizRepository;
        this.itemRepository = itemRepository;
        this.partRepository = partRepository;
        this.enrollmentRepository = enrollmentRepository;
        this.recapRepository = recapRepository;
        this.chapterLinks = chapterLinks;
        this.mistakes = mistakes;
        this.practicePool = new PracticePool(attemptService, quizRepository);
    }

    /** {@code finished} = the problems the student had so far, oldest first. */
    List<Candidate> candidates(User student, List<Given> finished, Instant now) {
        List<QuizAttempt> attempts = attemptRepository.findByStudentIdOrderByStartedAtDesc(student.getId());
        Set<Long> openTests = practicePool.quizIds(student, attempts, null);
        Set<Long> started = attempts.stream().map(a -> a.getQuiz().getId()).collect(Collectors.toSet());
        Set<String> met = new HashSet<>();
        finished.forEach(g -> met.add(words(g.statement())));
        if (!started.isEmpty()) {
            itemRepository.findProblemsOf(started).forEach(p -> met.add(words(p.getStatement())));
        }
        Instant weekAgo = now.minus(AGAIN_AFTER);

        List<Long> unfinished = mistakes.problemsToRedo(student.getId(), weekAgo);
        Set<Long> tests = itemRepository.findAllById(unfinished).stream().map(i -> i.getQuiz().getId())
                .collect(Collectors.toSet());
        tests.addAll(openTests.stream().filter(id -> !started.contains(id)).toList());
        tests.retainAll(openTests);
        Map<QuizItem, EnChapter> ofTests = problemsOf(tests);
        Map<Long, EnChapter> chapterOf = ofTests.entrySet().stream()
                .collect(Collectors.toMap(e -> e.getKey().getId(), Map.Entry::getValue));

        Predicate<RecapExercise> keptBack = keptBack(student, openTests);
        List<RecapExercise> collection = recapRepository.findByReviewOrderByTemaAscNumberAscIdAsc(RecapReview.APPROVED)
                .stream().filter(RecapExercise::readyForStudents).filter(e -> !keptBack.test(e)).toList();
        Map<Long, Given> last = new HashMap<>(); // by exercise
        finished.stream().filter(g -> g.exerciseId() != null).forEach(g -> last.put(g.exerciseId(), g));

        List<Candidate> candidates = new ArrayList<>();
        unfinished.stream().filter(chapterOf::containsKey)
                .forEach(id -> candidates.add(new Candidate(id, null, chapterOf.get(id).getId(), true)));
        collection.stream().filter(e -> last.containsKey(e.getId()))
                .filter(e -> last.get(e.getId()).result() != SelfGrade.CORRECT
                        && last.get(e.getId()).answeredAt().isBefore(weekAgo))
                .sorted(Comparator.comparing(e -> last.get(e.getId()).answeredAt()))
                .forEach(e -> candidates.add(new Candidate(null, e.getId(), e.getEnChapter().getId(), true)));
        ofTests.forEach((item, chapter) -> {
            if (!started.contains(item.getQuiz().getId()) && !met.contains(words(item.getStatement()))) {
                candidates.add(new Candidate(item.getId(), null, chapter.getId(), false));
            }
        });
        collection.stream()
                .filter(e -> !met.contains(words(e.getStatement())) && Collections.disjoint(e.getQuizIds(), started))
                .forEach(e -> candidates.add(new Candidate(null, e.getId(), e.getEnChapter().getId(), false)));
        return candidates;
    }

    /**
     * Whether the problem on the student's page may stay there: not once the teacher took it back, or once it is in a test
     * they are still to write.
     */
    boolean stillOffered(User student, Given problem) {
        List<QuizAttempt> attempts = attemptRepository.findByStudentIdOrderByStartedAtDesc(student.getId());
        if (problem.itemId() != null) {
            return itemRepository.findById(problem.itemId())
                    .filter(i -> i.getDeletedAt() == null)
                    .filter(i -> checkable(i, partRepository.findByItemIdOrderByPosition(i.getId())))
                    .map(i -> i.getQuiz().getId())
                    .filter(quizId -> practicePool.quizIds(student, attempts, quizId).contains(quizId))
                    .isPresent();
        }
        return recapRepository.findById(problem.exerciseId())
                .filter(RecapExercise::readyForStudents)
                .filter(e -> !keptBack(student, practicePool.quizIds(student, attempts, null)).test(e))
                .isPresent();
    }

    /**
     * The exercises a test for this student holds - one of their classes' or everyone's, drafts too - as long as its
     * answers are not theirs to see. Known by the test they were put in, and by their words when they were copied.
     */
    private Predicate<RecapExercise> keptBack(User student, Set<Long> openTests) {
        List<Long> classIds = new ArrayList<>(enrollmentRepository.findClassIdsByStudentId(student.getId()));
        classIds.add(-1L); // an IN list may not be empty
        Set<Long> others = new HashSet<>(quizRepository.findOthersPersonalQuizIds(student.getId()));
        others.addAll(attemptRepository.findOthersSimulationQuizIds(student.getId()));
        List<ProblemStatement> kept = itemRepository.findProblemsForClasses(classIds).stream()
                .filter(p -> !openTests.contains(p.getQuizId()) && !others.contains(p.getQuizId())).toList();
        Set<Long> quizIds = kept.stream().map(ProblemStatement::getQuizId).collect(Collectors.toSet());
        Set<String> statements = kept.stream().map(p -> words(p.getStatement())).collect(Collectors.toSet());
        return e -> statements.contains(words(e.getStatement())) || !Collections.disjoint(quizIds, e.getQuizIds());
    }

    /** The problems of these tests that can be given, with their EN chapter: test by test, in paper order. */
    private Map<QuizItem, EnChapter> problemsOf(Collection<Long> quizIds) {
        Map<QuizItem, EnChapter> problems = new LinkedHashMap<>();
        if (quizIds.isEmpty()) {
            return problems;
        }
        Map<Long, List<QuizItem>> byQuiz = itemRepository.findByQuizIdIn(quizIds).stream()
                .collect(Collectors.groupingBy(i -> i.getQuiz().getId(), TreeMap::new, Collectors.toList()));
        List<Long> openIds = byQuiz.values().stream().flatMap(List::stream)
                .filter(i -> i.getType() == QuizItemType.OPEN).map(QuizItem::getId).toList();
        if (openIds.isEmpty()) {
            return problems;
        }
        Map<Long, List<QuizItemPart>> parts = partRepository.findByItemIdInOrderByItemIdAscPositionAsc(openIds).stream()
                .collect(Collectors.groupingBy(p -> p.getItem().getId()));
        EnChapterLinks.Snapshot links = chapterLinks.snapshot();
        for (List<QuizItem> items : byQuiz.values()) {
            List<QuizItem> ordered = items.stream().sorted(Comparator.comparingInt(QuizItem::getPosition)).toList();
            EnChapterLinks.Resolved resolved = links.resolve(ordered); // the numbering needs every question of the test
            for (QuizItem item : ordered) {
                List<QuizItemPart> own = parts.getOrDefault(item.getId(), List.of());
                if (item.getType() == QuizItemType.OPEN && checkable(item, own)) {
                    Stream.concat(Stream.of(item).map(resolved::itemChapter), own.stream().map(resolved::partChapter))
                            .filter(Objects::nonNull).findFirst().ifPresent(chapter -> problems.put(item, chapter));
                }
            }
        }
        return problems;
    }

    /** A barem for all of it, and its picture if it needs one: otherwise the student cannot solve it or check it. */
    private static boolean checkable(QuizItem item, List<QuizItemPart> parts) {
        boolean picture = !item.isImageRequired() || item.getImageKey() != null;
        return picture && (StringUtils.hasText(item.getSolution())
                || !parts.isEmpty() && parts.stream().allMatch(p -> StringUtils.hasText(p.getSolution())));
    }

    /** What makes two statements the same problem: the words, not the spacing. */
    private static String words(String statement) {
        return statement == null ? "" : statement.strip().replaceAll("\\s+", " ").toLowerCase(Locale.ROOT);
    }
}
