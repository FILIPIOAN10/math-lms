package ro.mathlms.quiz;

import java.time.Instant;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Whether a student may see a test's answer key - the right option of each grilă, the numeric answers, the barem of each
 * question and requirement, the note on a wrong option - on their result (and their parent's), in the daily review and
 * in a chapter's practice. Only once they cannot hand the test in again (decided 2026-11-10): while a retake is left the
 * key would be copied into it, and the highest grade counts. A test open for practice shows it anyway - each practice
 * answer gives it away.
 * <p>
 * On a test with corrections (V142) the key also stays hidden while the student has wrong answers they have not tried to
 * correct ({@link #openCorrections}): their result hides only those questions, the other places the whole test.
 * <p>
 * "A retake left" is the rule the start button follows ({@link AttemptAllowance#retakeLeft()}): the test's limit plus the
 * student's "+1 încercare", counted from the last homework that gave the test to them; no limit = always one left. So a
 * "+1 încercare" or a catch-up redo hides the key again until that attempt is handed in.
 * <p>
 * Two queries for any number of students (their grants, their homework), a third when one of the tests has corrections;
 * the attempts are the caller's.
 */
public class AnswerKeys {

    private final QuizRepository quizRepository;

    public AnswerKeys(QuizRepository quizRepository) {
        this.quizRepository = quizRepository;
    }

    /**
     * For each student among {@code attempts}, the quizzes whose key they may not see yet. {@code attempts} must be all
     * of each student's attempts at each quiz that matters (any mode, any status), with the quiz loaded. A student or
     * quiz without attempts here is not in the answer: nothing of theirs to hide.
     */
    public Map<Long, Set<Long>> hiddenQuizzes(Collection<QuizAttempt> attempts) {
        Map<Long, Set<Long>> hidden = new HashMap<>(retakesLeft(attempts));
        openCorrections(attempts).forEach((studentId, byQuiz) ->
                hidden.computeIfAbsent(studentId, id -> new HashSet<>()).addAll(byQuiz.keySet()));
        return hidden;
    }

    /** ...those they may still hand in again. */
    private Map<Long, Set<Long>> retakesLeft(Collection<QuizAttempt> attempts) {
        Map<Long, Map<Long, List<QuizAttempt>>> byStudent = attempts.stream()
                .filter(a -> !a.getQuiz().isPracticeAllowed()) // a practice gives the key away anyway
                .collect(Collectors.groupingBy(a -> a.getStudent().getId(),
                        Collectors.groupingBy(a -> a.getQuiz().getId())));
        if (byStudent.isEmpty()) {
            return Map.of();
        }
        Set<Long> studentIds = byStudent.keySet();
        Map<Long, Map<Long, Integer>> extra = new HashMap<>();
        for (AttemptGrant grant : quizRepository.findAttemptGrantsOf(studentIds)) {
            extra.computeIfAbsent(grant.getStudent().getId(), id -> new HashMap<>())
                    .put(grant.getQuiz().getId(), grant.getExtra());
        }
        Map<Long, Map<Long, Instant>> homework = new HashMap<>();
        for (StudentHomeworkGiven given : quizRepository.findHomeworkGivenTo(studentIds)) {
            homework.computeIfAbsent(given.studentId(), id -> new HashMap<>()).put(given.quizId(), given.givenAt());
        }
        Map<Long, Set<Long>> hidden = new HashMap<>();
        byStudent.forEach((studentId, byQuiz) -> {
            Set<Long> quizzes = new HashSet<>();
            byQuiz.forEach((quizId, atQuiz) -> {
                Quiz quiz = atQuiz.get(0).getQuiz();
                Integer allowed = AttemptGrant.allowed(quiz.getMaxAttempts(),
                        extra.getOrDefault(studentId, Map.of()).getOrDefault(quizId, 0));
                Instant givenAt = homework.getOrDefault(studentId, Map.of()).get(quizId);
                if (AttemptAllowance.of(allowed, atQuiz, givenAt).retakeLeft()) {
                    quizzes.add(quizId);
                }
            });
            hidden.put(studentId, quizzes);
        });
        return hidden;
    }

    /** Whether the student of {@code attemptsAtQuiz} may not see the key of {@code quiz} yet. */
    public boolean hidden(Quiz quiz, List<QuizAttempt> attemptsAtQuiz) {
        return contains(hiddenQuizzes(attemptsAtQuiz), quiz);
    }

    /** Whether they may still hand it in again: then nothing of the key shows, whatever the question. */
    public boolean retakeLeft(Quiz quiz, List<QuizAttempt> attemptsAtQuiz) {
        return contains(retakesLeft(attemptsAtQuiz), quiz);
    }

    private static boolean contains(Map<Long, Set<Long>> byStudent, Quiz quiz) {
        return byStudent.values().stream().anyMatch(quizzes -> quizzes.contains(quiz.getId()));
    }

    /** The questions of {@code quiz} whose answers wait for the student's correction (see {@link #openCorrections}). */
    public Set<Long> openItems(Quiz quiz, List<QuizAttempt> attemptsAtQuiz) {
        Set<Long> items = new HashSet<>();
        openCorrections(attemptsAtQuiz).values().forEach(byQuiz -> items.addAll(byQuiz.getOrDefault(quiz.getId(), Set.of())));
        return items;
    }

    /**
     * The questions the student may correct on this paper now; empty unless it is the one that counts, finally graded,
     * with no retake left. {@code attemptsAtQuiz}: all of the student's at this test.
     */
    public Set<Long> correctable(QuizAttempt attempt, List<QuizAttempt> attemptsAtQuiz) {
        boolean counts = counted(attemptsAtQuiz).map(QuizAttempt::getId).filter(attempt.getId()::equals).isPresent();
        if (!counts || !attempt.getQuiz().offersCorrections() || retakeLeft(attempt.getQuiz(), attemptsAtQuiz)) {
            return Set.of();
        }
        return quizRepository.findOpenCorrections(List.of(attempt.getId())).stream().map(OpenCorrection::itemId)
                .collect(Collectors.toSet());
    }

    /**
     * Per student and test, the wrong questions not corrected yet, on the paper that counts and on any that waits for its
     * grade (it may become the one that counts).
     */
    private Map<Long, Map<Long, Set<Long>>> openCorrections(Collection<QuizAttempt> attempts) {
        Map<Long, QuizAttempt> papers = new HashMap<>();
        attempts.stream()
                .filter(a -> a.getMode() == AttemptMode.TEST && a.getStatus() != QuizAttemptStatus.IN_PROGRESS)
                .filter(a -> a.getQuiz().offersCorrections())
                .collect(Collectors.groupingBy(a -> List.of(a.getStudent().getId(), a.getQuiz().getId())))
                .values().forEach(atQuiz -> {
                    counted(atQuiz).ifPresent(a -> papers.put(a.getId(), a));
                    atQuiz.stream().filter(a -> a.getStatus() != QuizAttemptStatus.GRADED).forEach(a -> papers.put(a.getId(), a));
                });
        if (papers.isEmpty()) {
            return Map.of();
        }
        Map<Long, Map<Long, Set<Long>>> open = new HashMap<>();
        for (OpenCorrection row : quizRepository.findOpenCorrections(papers.keySet())) {
            QuizAttempt paper = papers.get(row.attemptId());
            open.computeIfAbsent(paper.getStudent().getId(), id -> new HashMap<>())
                    .computeIfAbsent(paper.getQuiz().getId(), id -> new HashSet<>()).add(row.itemId());
        }
        return open;
    }

    /** The highest final grade, the earlier paper on a tie - as {@link QuizAttemptRepository#findCountedAttempts}. */
    private static Optional<QuizAttempt> counted(Collection<QuizAttempt> atQuiz) {
        return atQuiz.stream()
                .filter(a -> a.getMode() == AttemptMode.TEST && a.getStatus() == QuizAttemptStatus.GRADED && a.getScore() != null)
                .max(Comparator.comparing(QuizAttempt::getScore).thenComparing(QuizAttempt::getId, Comparator.reverseOrder()));
    }
}
