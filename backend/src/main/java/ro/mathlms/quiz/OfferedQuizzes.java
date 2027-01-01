package ro.mathlms.quiz;

import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.content.SchoolClass;
import ro.mathlms.quiz.StudentQuizDtos.OfferedQuizDto;
import ro.mathlms.quiz.StudentQuizDtos.OpenAttemptDto;
import ro.mathlms.quiz.StudentQuizDtos.QuizPreviewDto;
import ro.mathlms.user.ExtraTime;
import ro.mathlms.user.User;
import java.time.Clock;
import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * The tests a student is offered ({@link QuizAttemptService}): the published ones they may see and open, the
 * "before you start" summary, and how many graded attempts each still allows. Plain code inside the service's
 * transactions, built by the service from its own repositories.
 */
final class OfferedQuizzes {

    private final QuizRepository quizRepository;
    private final QuizItemRepository itemRepository;
    private final QuizAttemptRepository attemptRepository;
    private final ItemResponseRepository responseRepository;
    private final EnrollmentRepository enrollmentRepository;
    private final Clock clock;

    OfferedQuizzes(QuizRepository quizRepository, QuizItemRepository itemRepository,
                   QuizAttemptRepository attemptRepository, ItemResponseRepository responseRepository,
                   EnrollmentRepository enrollmentRepository, Clock clock) {
        this.quizRepository = quizRepository;
        this.itemRepository = itemRepository;
        this.attemptRepository = attemptRepository;
        this.responseRepository = responseRepository;
        this.enrollmentRepository = enrollmentRepository;
        this.clock = clock;
    }

    /** The published tests this student may see ({@link QuizAttemptService#listPublished}). */
    List<Quiz> visibleTo(User student) {
        List<Long> classIds = enrollmentRepository.findClassIdsByStudentId(student.getId());
        Set<Long> notYet = notYetReleased(student, classIds);
        List<Quiz> visible = classIds.isEmpty()
                ? quizRepository.findByStatusAndSchoolClassIsNullOrderByTitle(QuizStatus.PUBLISHED)
                : quizRepository.findVisibleToClasses(QuizStatus.PUBLISHED, classIds);
        // 6.3: another student's EN simulation is on the class, but it is theirs alone.
        Set<Long> othersSimulations = new HashSet<>(attemptRepository.findOthersSimulationQuizIds(student.getId()));
        // 7.2: another student's test of a differentiated homework, likewise.
        othersSimulations.addAll(quizRepository.findOthersPersonalQuizIds(student.getId()));
        return visible.stream().filter(quiz -> !notYet.contains(quiz.getId()))
                .filter(quiz -> !othersSimulations.contains(quiz.getId())).toList();
    }

    /**
     * Tests this student may not see yet: published for a homework scheduled for later, hidden from everyone until its
     * release (V66) - unless a homework already released gave this student the test. One query when nothing is hidden.
     */
    private Set<Long> notYetReleased(User student, List<Long> classIds) {
        Instant now = Instant.now(clock);
        List<Long> hidden = quizRepository.findQuizIdsHiddenUntilRelease(now);
        if (hidden.isEmpty()) {
            return Set.of();
        }
        Set<Long> notYet = new HashSet<>(hidden);
        if (!classIds.isEmpty()) {
            quizRepository.findHomeworkGiven(classIds, student.getId(), now).forEach(given -> notYet.remove(given.quizId()));
        }
        return notYet;
    }

    /** Those tests, each with the attempts used and whether another may start ({@link QuizAttemptService#listOffered}). */
    List<OfferedQuizDto> offeredTo(User student) {
        Map<Long, List<QuizAttempt>> attempts = attemptRepository.findByStudentIdOrderByStartedAtDesc(student.getId()).stream()
                .collect(Collectors.groupingBy(a -> a.getQuiz().getId()));
        Map<Long, Instant> homework = homeworkGivenAt(student);
        Map<Long, Integer> extra = quizRepository.findAttemptGrants(student.getId()).stream()
                .collect(Collectors.toMap(g -> g.getQuiz().getId(), AttemptGrant::getExtra));
        return visibleTo(student).stream()
                .map(quiz -> OfferedQuizDto.of(quiz, AttemptAllowance.of(
                        AttemptGrant.allowed(quiz.getMaxAttempts(), extra.getOrDefault(quiz.getId(), 0)),
                        attempts.getOrDefault(quiz.getId(), List.of()), homework.get(quiz.getId())),
                        student.getExtraTimePercent()))
                .toList();
    }

    /** The attempts this student may hand in at the quiz: its limit plus any the teacher gave them (null = no limit). */
    private Integer allowedAttempts(Quiz quiz, User student) {
        return AttemptGrant.allowed(quiz.getMaxAttempts(), (int) quizRepository.extraAttempts(quiz.getId(), student.getId()));
    }

    /** The attempts the student has used at the test and whether another graded one may start. */
    AttemptAllowance allowanceFor(Quiz quiz, User student) {
        return AttemptAllowance.of(allowedAttempts(quiz, student),
                attemptRepository.findByStudentIdAndQuizIdIn(student.getId(), List.of(quiz.getId())),
                homeworkGivenAt(student).get(quiz.getId()));
    }

    /** When each quiz was last given as homework to one of the student's classes. */
    private Map<Long, Instant> homeworkGivenAt(User student) {
        List<Long> classIds = enrollmentRepository.findClassIdsByStudentId(student.getId());
        if (classIds.isEmpty()) {
            return Map.of();
        }
        return quizRepository.findHomeworkGiven(classIds, student.getId(), Instant.now(clock)).stream()
                .collect(Collectors.toMap(HomeworkGiven::quizId, HomeworkGiven::givenAt));
    }

    /**
     * A quiz is open to everyone unless assigned to a class — then only to that class's students — and never while it
     * waits for the release of the homework it was published for ({@link #notYetReleased}). Once the class is in the
     * archive only whoever had started it comes back to it, to finish.
     */
    private boolean isVisibleTo(Quiz quiz, User student) {
        SchoolClass schoolClass = quiz.getSchoolClass();
        boolean inClass = schoolClass == null || (schoolClass.isArchived()
                ? attemptRepository.existsByStudentIdAndQuizIdAndStatus(student.getId(), quiz.getId(), QuizAttemptStatus.IN_PROGRESS)
                : enrollmentRepository.attends(student.getId(), schoolClass.getId()));
        return inClass && !notYetReleased(student, enrollmentRepository.findClassIdsByStudentId(student.getId()))
                .contains(quiz.getId())
                && !quizRepository.isPersonalQuizOfAnother(quiz.getId(), student.getId()); // 7.2: theirs alone
    }

    /** The "before you start" summary of a test this student may open ({@link QuizAttemptService#getPreview}). */
    QuizPreviewDto preview(Long quizId, User student) {
        Quiz quiz = requireTakeable(quizId, student);
        int maxScore = itemRepository.sumPointsByQuiz(List.of(quizId)).stream()
                .findFirst().map(m -> m.maxScore().intValue()).orElse(0);
        List<QuizAttempt> attempts = attemptRepository.findByStudentIdAndQuizIdIn(student.getId(), List.of(quizId));
        AttemptAllowance allowance = AttemptAllowance.of(allowedAttempts(quiz, student), attempts,
                homeworkGivenAt(student).get(quizId));
        Instant now = Instant.now(clock);
        return new QuizPreviewDto(quiz.getId(), quiz.getTitle(), quiz.getDescription(),
                ExtraTime.minutesFor(quiz.getTimeLimitMinutes(), student.getExtraTimePercent()),
                quiz.isPracticeAllowed(), (int) itemRepository.countByQuizId(quizId), maxScore,
                allowance.maxAttempts(), allowance.used(), allowance.blockedBy(),
                openAttempt(attempts, AttemptMode.TEST, now), openAttempt(attempts, AttemptMode.PRACTICE, now),
                (int) itemRepository.countByQuizIdAndType(quizId, QuizItemType.OPEN),
                quiz.getTimeLimitMinutes() == null ? 0 : student.getExtraTimePercent());
    }

    /** The attempt of this mode the start would resume; one whose time ran out is handed in on start, not resumed. */
    private OpenAttemptDto openAttempt(List<QuizAttempt> attempts, AttemptMode mode, Instant now) {
        return attempts.stream()
                .filter(a -> a.getMode() == mode && a.getStatus() == QuizAttemptStatus.IN_PROGRESS)
                .filter(a -> !a.isOverdue(now, QuizAttemptService.SUBMIT_GRACE))
                .findFirst()
                .map(a -> new OpenAttemptDto(
                        (int) responseRepository.findByAttemptId(a.getId()).stream().filter(ItemResponse::isAnswered).count(),
                        a.getDeadlineAt(), now,
                        a.isOnPaper() ? "/p/" + a.getPaperPrint().getToken() + "/" + a.getPaperVariant() : null))
                .orElse(null);
    }

    /** A published test this student may open; anything else is the same 404 as an id that does not exist. */
    Quiz requireTakeable(Long quizId, User student) {
        return quizRepository.findById(quizId)
                .filter(q -> q.getStatus() == QuizStatus.PUBLISHED)
                .filter(q -> isVisibleTo(q, student))
                .orElseThrow(() -> new QuizNotFoundException("Quiz", quizId));
    }
}
