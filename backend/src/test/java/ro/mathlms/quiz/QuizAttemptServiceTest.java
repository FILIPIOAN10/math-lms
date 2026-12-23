package ro.mathlms.quiz;

import ro.mathlms.storage.StorageProperties;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.multipart.MultipartFile;
import ro.mathlms.audit.AuditAction;
import ro.mathlms.audit.AuditEvent;
import ro.mathlms.audit.AuditLog;
import ro.mathlms.cache.AfterCommitCacheEvictor;
import ro.mathlms.cache.CacheNames;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.content.SchoolClass;
import ro.mathlms.quiz.StudentQuizDtos.AttemptResultDto;
import ro.mathlms.quiz.StudentQuizDtos.AttemptResultViewDto;
import ro.mathlms.quiz.AdminAttemptDtos.AdminAttemptDetailDto;
import ro.mathlms.quiz.AdminAttemptDtos.AdminAttemptSummaryDto;
import ro.mathlms.quiz.StudentQuizDtos.ItemResultDto;
import ro.mathlms.quiz.StudentQuizDtos.MyAttemptDto;
import ro.mathlms.quiz.StudentQuizDtos.StartedAttemptDto;
import ro.mathlms.quiz.StudentQuizDtos.StudentItemDto;
import ro.mathlms.quiz.StudentQuizDtos.StudentOptionDto;
import ro.mathlms.storage.FileService;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class QuizAttemptServiceTest {

    private final QuizRepository quizRepository = mock(QuizRepository.class);
    private final QuizItemRepository itemRepository = mock(QuizItemRepository.class);
    private final QuizOptionRepository optionRepository = mock(QuizOptionRepository.class);
    private final QuizAttemptRepository attemptRepository = mock(QuizAttemptRepository.class);
    private final ItemResponseRepository responseRepository = mock(ItemResponseRepository.class);
    private final UserRepository userRepository = mock(UserRepository.class);
    private final FileService fileService = mock(FileService.class);
    private final EnrollmentRepository enrollmentRepository = mock(EnrollmentRepository.class);
    private final AfterCommitCacheEvictor cacheEvictor = mock(AfterCommitCacheEvictor.class);
    private final ResultNotifier resultNotifier = mock(ResultNotifier.class);
    private final AuditLog auditLog = mock(AuditLog.class);
    private final QuizAttemptService service = new QuizAttemptService(
            quizRepository, itemRepository, optionRepository,
            mock(QuizItemHintRepository.class), attemptRepository, responseRepository, userRepository,
            enrollmentRepository, cacheEvictor, resultNotifier, fileService, auditLog, java.time.Clock.systemUTC(),
            new StorageProperties("uploads/quiz-photos", null, null, null), mock(QuizItemPartRepository.class), NoEnChapterLinks.create());
    private final AttemptGradingService grading = new AttemptGradingService(attemptRepository, itemRepository,
            mock(QuizItemPartRepository.class), responseRepository, auditLog, service);

    private static final String EMAIL = "elev@scoala.ro";

    private final User student = withId(new User(EMAIL, "Elev Pop", Role.STUDENT), 1L);
    private final Quiz quiz = published(withId(new Quiz("Simulare EN", null), 10L));

    private static <T> T withId(T entity, long id) {
        ReflectionTestUtils.setField(entity, "id", id);
        return entity;
    }

    private static Quiz published(Quiz quiz) {
        quiz.publish();
        return quiz;
    }

    private QuizItem singleChoice(long id, int points) {
        return withId(new QuizItem(quiz, 1, QuizItemType.SINGLE_CHOICE, "s", points, null), id);
    }

    private QuizItem open(long id, int points) {
        return withId(new QuizItem(quiz, 2, QuizItemType.OPEN, "s", points, null), id);
    }

    private QuizOption option(QuizItem item, long id, boolean correct) {
        return withId(new QuizOption(item, 0, "opt", correct), id);
    }

    private QuizAttempt attempt(long id, User owner) {
        return withId(new QuizAttempt(quiz, owner), id);
    }

    // --- cache eviction (Phase 5.5) ---

    @Test
    void anAutoGradedSubmitEvictsTheStudentsProgressAndTheQuizStats() {
        QuizItem item = singleChoice(100L, 5);
        QuizOption correct = option(item, 1000L, true);
        QuizAttempt inProgress = attempt(50L, student);
        ItemResponse answer = new ItemResponse(inProgress, item);
        answer.answerSingleChoice(correct);
        when(attemptRepository.findByIdForUpdate(50L)).thenReturn(Optional.of(inProgress));
        when(itemRepository.findByQuizIdOrderByPosition(10L)).thenReturn(List.of(item)); // no OPEN item
        when(responseRepository.findByAttemptId(50L)).thenReturn(List.of(answer));

        service.submit(50L, EMAIL);

        verify(cacheEvictor).evict(CacheNames.PROGRESS, EMAIL);
        verify(cacheEvictor).evict(CacheNames.QUIZ_STATS, 10L);
        verify(resultNotifier).resultGraded(inProgress); // the "result is ready" emails are queued too
    }

    @Test
    void aSubmitThatStillWaitsForTheTeacherEvictsNothing() {
        QuizItem item = open(101L, 10);
        QuizAttempt inProgress = attempt(50L, student);
        when(attemptRepository.findByIdForUpdate(50L)).thenReturn(Optional.of(inProgress));
        when(itemRepository.findByQuizIdOrderByPosition(10L)).thenReturn(List.of(item));
        when(responseRepository.findByAttemptId(50L)).thenReturn(List.of());

        service.submit(50L, EMAIL);

        verify(cacheEvictor, never()).evict(any(), any());
        verify(resultNotifier, never()).resultGraded(any());
    }

    // --- progress over time (Phase 5.3) ---

    private QuizAttempt gradedAttempt(long id, Quiz forQuiz, int score) {
        QuizAttempt graded = withId(new QuizAttempt(forQuiz, student), id);
        graded.submit();
        graded.markGraded(score);
        return graded;
    }

    @Test
    void progressListsGradedAttemptsWithThePercentOfTheQuizsMaxScore() {
        QuizAttempt first = gradedAttempt(50L, quiz, 13);
        when(userRepository.findByEmail(EMAIL)).thenReturn(Optional.of(student));
        when(attemptRepository.findByStudentIdAndStatusAndModeOrderBySubmittedAtAsc(1L, QuizAttemptStatus.GRADED, AttemptMode.TEST))
                .thenReturn(List.of(first));
        when(itemRepository.sumPointsByQuiz(List.of(10L))).thenReturn(List.of(new QuizMaxScore(10L, 15L)));

        List<StudentQuizDtos.ProgressPointDto> progress = service.getProgress(EMAIL);

        assertThat(progress).singleElement().satisfies(point -> {
            assertThat(point.attemptId()).isEqualTo(50L);
            assertThat(point.quizTitle()).isEqualTo("Simulare EN");
            assertThat(point.score()).isEqualTo(13);
            assertThat(point.maxScore()).isEqualTo(15);
            assertThat(point.percent()).isEqualTo(87); // 86.67 rounded
        });
    }

    @Test
    void progressIsEmptyAndSkipsTheScoreLookupWhenNothingIsGradedYet() {
        when(userRepository.findByEmail(EMAIL)).thenReturn(Optional.of(student));
        when(attemptRepository.findByStudentIdAndStatusAndModeOrderBySubmittedAtAsc(1L, QuizAttemptStatus.GRADED, AttemptMode.TEST))
                .thenReturn(List.of());

        assertThat(service.getProgress(EMAIL)).isEmpty();
        verify(itemRepository, never()).sumPointsByQuiz(any());
    }

    @Test
    void aQuizWithoutPointsGivesZeroPercentInsteadOfDividingByZero() {
        QuizAttempt zero = gradedAttempt(51L, quiz, 0);
        when(userRepository.findByEmail(EMAIL)).thenReturn(Optional.of(student));
        when(attemptRepository.findByStudentIdAndStatusAndModeOrderBySubmittedAtAsc(1L, QuizAttemptStatus.GRADED, AttemptMode.TEST))
                .thenReturn(List.of(zero));
        when(itemRepository.sumPointsByQuiz(List.of(10L))).thenReturn(List.of());

        assertThat(service.getProgress(EMAIL)).singleElement().satisfies(point -> {
            assertThat(point.maxScore()).isZero();
            assertThat(point.percent()).isZero();
        });
    }

    // --- class visibility (Step 2.4b) ---

    private Quiz assignedTo(Quiz target, long classId) {
        target.assignToClass(withId(new SchoolClass("Clasa " + classId, null), classId));
        return target;
    }

    @Test
    void listPublishedForAStudentWithoutClassesOnlyShowsQuizzesForEveryone() {
        when(userRepository.findByEmail(EMAIL)).thenReturn(Optional.of(student));
        when(enrollmentRepository.findClassIdsByStudentId(1L)).thenReturn(List.of());
        when(quizRepository.findByStatusAndSchoolClassIsNullOrderByTitle(QuizStatus.PUBLISHED))
                .thenReturn(List.of(quiz));

        assertThat(service.listPublished(EMAIL)).containsExactly(quiz);
        verify(quizRepository, never()).findVisibleToClasses(any(), any());
    }

    @Test
    void listPublishedForAnEnrolledStudentAlsoShowsTheirClassQuizzes() {
        Quiz forTheirClass = assignedTo(published(withId(new Quiz("Clasa mea", null), 12L)), 5L);
        when(userRepository.findByEmail(EMAIL)).thenReturn(Optional.of(student));
        when(enrollmentRepository.findClassIdsByStudentId(1L)).thenReturn(List.of(5L));
        when(quizRepository.findVisibleToClasses(QuizStatus.PUBLISHED, List.of(5L)))
                .thenReturn(List.of(quiz, forTheirClass));

        assertThat(service.listPublished(EMAIL)).containsExactly(quiz, forTheirClass);
        verify(quizRepository, never()).findByStatusAndSchoolClassIsNullOrderByTitle(any());
    }

    @Test
    void aQuizPublishedForHomeworkScheduledForLaterIsNeitherListedNorStartable() {
        Quiz scheduled = assignedTo(published(withId(new Quiz("Teza de vineri", null), 12L)), 5L);
        when(userRepository.findByEmail(EMAIL)).thenReturn(Optional.of(student));
        when(enrollmentRepository.findClassIdsByStudentId(1L)).thenReturn(List.of(5L));
        when(quizRepository.findVisibleToClasses(QuizStatus.PUBLISHED, List.of(5L)))
                .thenReturn(List.of(quiz, scheduled));
        when(quizRepository.findQuizIdsHiddenUntilRelease(any())).thenReturn(List.of(12L));
        when(quizRepository.findById(12L)).thenReturn(Optional.of(scheduled));
        when(enrollmentRepository.existsByStudentIdAndSchoolClassId(1L, 5L)).thenReturn(true);

        assertThat(service.listPublished(EMAIL)).containsExactly(quiz);
        // 404 like any quiz the student may not see: the id must not confirm a test is coming
        assertThatThrownBy(() -> service.startAttempt(12L, EMAIL)).isInstanceOf(QuizNotFoundException.class);
        assertThatThrownBy(() -> service.getPreview(12L, EMAIL)).isInstanceOf(QuizNotFoundException.class);
        verify(attemptRepository, never()).save(any());
    }

    @Test
    void aHiddenTestStaysHiddenFromAStudentWithNoClassAndVisibleToOneWhoGotItByAnEarlierHomework() {
        Quiz forEveryone = published(withId(new Quiz("Teza de vineri", null), 12L));
        when(userRepository.findByEmail(EMAIL)).thenReturn(Optional.of(student));
        when(quizRepository.findQuizIdsHiddenUntilRelease(any())).thenReturn(List.of(12L));

        when(quizRepository.findByStatusAndSchoolClassIsNullOrderByTitle(QuizStatus.PUBLISHED))
                .thenReturn(List.of(quiz, forEveryone));
        assertThat(service.listPublished(EMAIL)).containsExactly(quiz); // no class: hidden all the same

        when(enrollmentRepository.findClassIdsByStudentId(1L)).thenReturn(List.of(5L));
        when(quizRepository.findVisibleToClasses(QuizStatus.PUBLISHED, List.of(5L))).thenReturn(List.of(quiz, forEveryone));
        when(quizRepository.findHomeworkGiven(eq(List.of(5L)), eq(1L), any()))
                .thenReturn(List.of(new HomeworkGiven(12L, java.time.Instant.EPOCH)));
        assertThat(service.listPublished(EMAIL)).containsExactly(quiz, forEveryone);
    }

    @Test
    void aShuffledTestComesBackInTheAttemptsOwnOrderTheSameOnEveryResume() {
        quiz.shuffle(true, true);
        List<QuizItem> items = java.util.stream.LongStream.rangeClosed(1, 8).mapToObj(id -> singleChoice(id, 1)).toList();
        List<QuizOption> options = java.util.stream.IntStream.rangeClosed(1, 5)
                .mapToObj(n -> withId(new QuizOption(items.get(0), n, "o" + n, n == 1), 100L + n)).toList();
        when(userRepository.findByEmail(EMAIL)).thenReturn(Optional.of(student));
        when(quizRepository.findById(10L)).thenReturn(Optional.of(quiz));
        when(attemptRepository.findByQuizIdAndStudentIdAndStatusAndMode(10L, 1L, QuizAttemptStatus.IN_PROGRESS, AttemptMode.TEST))
                .thenReturn(Optional.empty());
        when(attemptRepository.save(any(QuizAttempt.class))).thenAnswer(i -> withId(i.getArgument(0), 60L));
        when(itemRepository.findByQuizIdOrderByPosition(10L)).thenReturn(items);
        when(optionRepository.findByItemIdInOrderByItemIdAscPositionAsc(any())).thenReturn(options);

        StartedAttemptDto first = service.startAttempt(10L, EMAIL);
        List<Long> order = first.quiz().items().stream().map(StudentItemDto::id).toList();
        List<Long> optionOrder = first.quiz().items().stream().filter(i -> i.id() == 1L).findFirst().orElseThrow()
                .options().stream().map(StudentOptionDto::id).toList();

        assertThat(order).containsExactlyInAnyOrder(1L, 2L, 3L, 4L, 5L, 6L, 7L, 8L).isNotEqualTo(List.of(1L, 2L, 3L, 4L, 5L, 6L, 7L, 8L));
        assertThat(optionOrder).containsExactlyInAnyOrder(101L, 102L, 103L, 104L, 105L);
        assertThat(AttemptOrder.items(withId(new QuizAttempt(quiz, student, java.time.Instant.now()), 60L), items))
                .extracting(QuizItem::getId).containsExactlyElementsOf(order); // a resume reopens the same order
    }

    @Test
    void startRejectsAQuizOfAClassTheStudentIsNotIn() {
        Quiz otherClass = assignedTo(published(withId(new Quiz("Alta clasă", null), 13L)), 9L);
        when(userRepository.findByEmail(EMAIL)).thenReturn(Optional.of(student));
        when(quizRepository.findById(13L)).thenReturn(Optional.of(otherClass));
        when(enrollmentRepository.existsByStudentIdAndSchoolClassId(1L, 9L)).thenReturn(false);

        // 404, not 403: a guessed quiz id must not confirm that the quiz exists
        assertThatThrownBy(() -> service.startAttempt(13L, EMAIL))
                .isInstanceOf(QuizNotFoundException.class);
        verify(attemptRepository, never()).save(any());
    }

    @Test
    void startAllowsAQuizOfAClassTheStudentIsIn() {
        Quiz mine = assignedTo(published(withId(new Quiz("Clasa mea", null), 12L)), 5L);
        when(userRepository.findByEmail(EMAIL)).thenReturn(Optional.of(student));
        when(quizRepository.findById(12L)).thenReturn(Optional.of(mine));
        when(enrollmentRepository.existsByStudentIdAndSchoolClassId(1L, 5L)).thenReturn(true);
        when(attemptRepository.findByQuizIdAndStudentIdAndStatusAndMode(12L, 1L, QuizAttemptStatus.IN_PROGRESS, AttemptMode.TEST))
                .thenReturn(Optional.empty());
        when(attemptRepository.save(any(QuizAttempt.class))).thenAnswer(i -> withId(i.getArgument(0), 60L));
        when(itemRepository.findByQuizIdOrderByPosition(12L)).thenReturn(List.of());

        assertThat(service.startAttempt(12L, EMAIL).attemptId()).isEqualTo(60L);
    }

    // --- startAttempt ---

    @Test
    void startRejectsUnpublishedQuiz() {
        Quiz draft = withId(new Quiz("Ciornă", null), 11L);
        when(userRepository.findByEmail(EMAIL)).thenReturn(Optional.of(student));
        when(quizRepository.findById(11L)).thenReturn(Optional.of(draft));

        assertThatThrownBy(() -> service.startAttempt(11L, EMAIL))
                .isInstanceOf(QuizNotFoundException.class);
        verify(attemptRepository, never()).save(any());
    }

    @Test
    void startResumesExistingInProgressAttempt() {
        QuizItem item = singleChoice(100L, 5);
        QuizOption a = option(item, 1000L, true);
        QuizAttempt existing = attempt(50L, student);
        when(userRepository.findByEmail(EMAIL)).thenReturn(Optional.of(student));
        when(quizRepository.findById(10L)).thenReturn(Optional.of(quiz));
        when(attemptRepository.findByQuizIdAndStudentIdAndStatusAndMode(10L, 1L, QuizAttemptStatus.IN_PROGRESS, AttemptMode.TEST))
                .thenReturn(Optional.of(existing));
        when(itemRepository.findByQuizIdOrderByPosition(10L)).thenReturn(List.of(item));
        when(optionRepository.findByItemIdInOrderByItemIdAscPositionAsc(List.of(100L))).thenReturn(List.of(a));

        StartedAttemptDto dto = service.startAttempt(10L, EMAIL);

        assertThat(dto.attemptId()).isEqualTo(50L);
        assertThat(dto.status()).isEqualTo(QuizAttemptStatus.IN_PROGRESS);
        assertThat(dto.quiz().items()).hasSize(1);
        assertThat(dto.quiz().items().get(0).options()).extracting(o -> o.id()).containsExactly(1000L);
        verify(attemptRepository, never()).save(any());
        // a whole class opens the test at once: the options come in one query, never one per question
        verify(optionRepository, never()).findByItemIdOrderByPosition(any());
    }

    @Test
    void startCreatesAttemptWhenNoneInProgress() {
        when(userRepository.findByEmail(EMAIL)).thenReturn(Optional.of(student));
        when(quizRepository.findById(10L)).thenReturn(Optional.of(quiz));
        when(attemptRepository.findByQuizIdAndStudentIdAndStatusAndMode(10L, 1L, QuizAttemptStatus.IN_PROGRESS, AttemptMode.TEST))
                .thenReturn(Optional.empty());
        when(attemptRepository.save(any(QuizAttempt.class))).thenAnswer(i -> withId(i.getArgument(0), 51L));
        when(itemRepository.findByQuizIdOrderByPosition(10L)).thenReturn(List.of());

        StartedAttemptDto dto = service.startAttempt(10L, EMAIL);

        assertThat(dto.attemptId()).isEqualTo(51L);
        verify(attemptRepository).save(any(QuizAttempt.class));
    }

    // --- saveResponse ---

    @Test
    void saveResponseRecordsTheChoice() {
        QuizItem item = singleChoice(100L, 5);
        QuizOption a = option(item, 1000L, true);
        QuizAttempt attempt = attempt(50L, student);
        when(attemptRepository.findByIdForUpdate(50L)).thenReturn(Optional.of(attempt));
        when(itemRepository.findById(100L)).thenReturn(Optional.of(item));
        when(optionRepository.findById(1000L)).thenReturn(Optional.of(a));
        when(responseRepository.findByAttemptIdAndItemId(50L, 100L)).thenReturn(Optional.empty());

        service.saveResponse(50L, 100L, 1000L, EMAIL);

        verify(responseRepository).save(any(ItemResponse.class));
    }

    /** Saves a choice of option 1000 on question 100 of attempt 50 said "Știu sigur", and returns what was stored. */
    private ItemResponse savedSure(QuizAttempt attempt) {
        QuizItem item = singleChoice(100L, 5);
        QuizOption a = option(item, 1000L, true);
        when(attemptRepository.findByIdForUpdate(50L)).thenReturn(Optional.of(attempt));
        when(itemRepository.findById(100L)).thenReturn(Optional.of(item));
        when(optionRepository.findById(1000L)).thenReturn(Optional.of(a));
        when(responseRepository.findByAttemptIdAndItemId(50L, 100L)).thenReturn(Optional.empty());

        service.saveResponse(50L, 100L, 1000L, java.util.UUID.randomUUID(), 1L, Confidence.SURE, EMAIL);

        ArgumentCaptor<ItemResponse> saved = ArgumentCaptor.forClass(ItemResponse.class);
        verify(responseRepository).save(saved.capture());
        return saved.getValue();
    }

    @Test
    void anUntimedTestKeepsHowSureTheStudentWas() {
        assertThat(savedSure(attempt(50L, student)).getConfidence()).isEqualTo(Confidence.SURE);
    }

    @Test
    void aTimedTestNeverKeepsHowSureTheStudentWas() {
        quiz.changeTimeLimit(30); // never asked there: the clock already presses enough
        QuizAttempt timed = withId(new QuizAttempt(quiz, student, java.time.Instant.now(), AttemptMode.TEST), 50L);

        ItemResponse saved = savedSure(timed);

        assertThat(saved.getSelectedOption().getId()).isEqualTo(1000L);
        assertThat(saved.getConfidence()).isNull();
    }

    @Test
    void saveResponseRejectsOtherStudentsAttempt() {
        User other = withId(new User("altul@scoala.ro", "Altul", Role.STUDENT), 2L);
        QuizAttempt attempt = attempt(50L, other);
        when(attemptRepository.findByIdForUpdate(50L)).thenReturn(Optional.of(attempt));

        assertThatThrownBy(() -> service.saveResponse(50L, 100L, 1000L, EMAIL))
                .isInstanceOf(QuizNotFoundException.class);
    }

    @Test
    void saveResponseRejectsSubmittedAttempt() {
        QuizAttempt attempt = attempt(50L, student);
        attempt.submit();
        when(attemptRepository.findByIdForUpdate(50L)).thenReturn(Optional.of(attempt));

        assertThatThrownBy(() -> service.saveResponse(50L, 100L, 1000L, EMAIL))
                .isInstanceOf(InvalidQuizException.class)
                .hasMessage("Testul a fost deja predat.");
    }

    @Test
    void saveResponseRejectsOpenItem() {
        QuizItem openItem = open(101L, 30);
        QuizAttempt attempt = attempt(50L, student);
        when(attemptRepository.findByIdForUpdate(50L)).thenReturn(Optional.of(attempt));
        when(itemRepository.findById(101L)).thenReturn(Optional.of(openItem));

        assertThatThrownBy(() -> service.saveResponse(50L, 101L, 1000L, EMAIL))
                .isInstanceOf(InvalidQuizException.class);
        verify(responseRepository, never()).save(any());
    }

    @Test
    void saveResponseRejectsOptionFromAnotherItem() {
        QuizItem item = singleChoice(100L, 5);
        QuizItem otherItem = singleChoice(102L, 5);
        QuizOption strayOption = option(otherItem, 1002L, true);
        QuizAttempt attempt = attempt(50L, student);
        when(attemptRepository.findByIdForUpdate(50L)).thenReturn(Optional.of(attempt));
        when(itemRepository.findById(100L)).thenReturn(Optional.of(item));
        when(optionRepository.findById(1002L)).thenReturn(Optional.of(strayOption));

        assertThatThrownBy(() -> service.saveResponse(50L, 100L, 1002L, EMAIL))
                .isInstanceOf(InvalidQuizException.class)
                .hasMessage("Varianta nu aparține acestei întrebări.");
    }

    // --- submit ---

    @Test
    void submitAutoGradesPureGrilaAndFinalises() {
        QuizItem item = singleChoice(100L, 5);
        QuizOption correct = option(item, 1000L, true);
        QuizAttempt attempt = attempt(50L, student);
        ItemResponse response = new ItemResponse(attempt, item);
        response.answerSingleChoice(correct);
        when(attemptRepository.findByIdForUpdate(50L)).thenReturn(Optional.of(attempt));
        when(itemRepository.findByQuizIdOrderByPosition(10L)).thenReturn(List.of(item));
        when(responseRepository.findByAttemptId(50L)).thenReturn(List.of(response));

        AttemptResultDto result = service.submit(50L, EMAIL);

        assertThat(result.status()).isEqualTo(QuizAttemptStatus.GRADED);
        assertThat(result.autoScore()).isEqualTo(5);
        assertThat(result.autoMaxScore()).isEqualTo(5);
        assertThat(result.finalScore()).isEqualTo(5);
        assertThat(response.getCorrect()).isTrue();
        assertThat(response.getAwardedPoints()).isEqualTo(5);
    }

    @Test
    void submitScoresWrongAndUnansweredAsZero() {
        QuizItem answered = singleChoice(100L, 5);
        QuizItem unanswered = singleChoice(101L, 7);
        QuizOption wrong = option(answered, 1001L, false);
        QuizAttempt attempt = attempt(50L, student);
        ItemResponse response = new ItemResponse(attempt, answered);
        response.answerSingleChoice(wrong);
        when(attemptRepository.findByIdForUpdate(50L)).thenReturn(Optional.of(attempt));
        when(itemRepository.findByQuizIdOrderByPosition(10L)).thenReturn(List.of(answered, unanswered));
        when(responseRepository.findByAttemptId(50L)).thenReturn(List.of(response));

        AttemptResultDto result = service.submit(50L, EMAIL);

        assertThat(result.status()).isEqualTo(QuizAttemptStatus.GRADED);
        assertThat(result.autoScore()).isZero();
        assertThat(result.autoMaxScore()).isEqualTo(12);
        assertThat(result.finalScore()).isZero();
        assertThat(response.getCorrect()).isFalse();
        assertThat(response.getAwardedPoints()).isZero();
    }

    @Test
    void submitLeavesAttemptPendingWhenOpenItemsExist() {
        QuizItem grila = singleChoice(100L, 5);
        QuizItem deschis = open(101L, 30);
        QuizOption correct = option(grila, 1000L, true);
        QuizAttempt attempt = attempt(50L, student);
        ItemResponse response = new ItemResponse(attempt, grila);
        response.answerSingleChoice(correct);
        when(attemptRepository.findByIdForUpdate(50L)).thenReturn(Optional.of(attempt));
        when(itemRepository.findByQuizIdOrderByPosition(10L)).thenReturn(List.of(grila, deschis));
        when(responseRepository.findByAttemptId(50L)).thenReturn(List.of(response));

        AttemptResultDto result = service.submit(50L, EMAIL);

        assertThat(result.status()).isEqualTo(QuizAttemptStatus.SUBMITTED);
        assertThat(result.autoScore()).isEqualTo(5);
        assertThat(result.autoMaxScore()).isEqualTo(5);
        assertThat(result.finalScore()).isNull();
    }

    @Test
    void submitRejectsOtherStudentsAttempt() {
        User other = withId(new User("altul@scoala.ro", "Altul", Role.STUDENT), 2L);
        QuizAttempt attempt = attempt(50L, other);
        when(attemptRepository.findByIdForUpdate(50L)).thenReturn(Optional.of(attempt));

        assertThatThrownBy(() -> service.submit(50L, EMAIL))
                .isInstanceOf(QuizNotFoundException.class);
    }

    // --- uploadOpenPhoto ---

    private static MultipartFile image() {
        return new MockMultipartFile("file", "rezolvare.jpg", "image/jpeg", ro.mathlms.storage.TestImages.jpeg(40, 30));
    }

    @Test
    void uploadStoresThePhotoAsAPageOfTheAnswer() throws Exception {
        QuizItem openItem = open(101L, 30);
        QuizAttempt attempt = attempt(50L, student);
        when(attemptRepository.findByIdForUpdate(50L)).thenReturn(Optional.of(attempt));
        when(itemRepository.findById(101L)).thenReturn(Optional.of(openItem));
        when(responseRepository.findByAttemptIdAndItemId(50L, 101L)).thenReturn(Optional.empty());
        when(fileService.uploadImage(eq("uploads/quiz-photos"), any())).thenReturn("stored.jpg");

        service.uploadOpenPhoto(50L, 101L, image(), EMAIL);

        ArgumentCaptor<ItemResponse> saved = ArgumentCaptor.forClass(ItemResponse.class);
        verify(responseRepository).saveAndFlush(saved.capture());
        assertThat(saved.getValue().getPhotos()).extracting(ResponsePhoto::getImageKey).containsExactly("stored.jpg");
    }

    @Test
    void anotherUploadAddsAPageAndKeepsTheEarlierOnes() throws Exception {
        QuizItem openItem = open(101L, 30);
        QuizAttempt attempt = attempt(50L, student);
        ItemResponse existing = new ItemResponse(attempt, openItem);
        existing.addPhoto("old.jpg", java.time.Instant.EPOCH);
        when(attemptRepository.findByIdForUpdate(50L)).thenReturn(Optional.of(attempt));
        when(itemRepository.findById(101L)).thenReturn(Optional.of(openItem));
        when(responseRepository.findByAttemptIdAndItemId(50L, 101L)).thenReturn(Optional.of(existing));
        when(fileService.uploadImage(eq("uploads/quiz-photos"), any())).thenReturn("new.jpg");

        service.uploadOpenPhoto(50L, 101L, image(), EMAIL);

        assertThat(existing.getPhotos()).extracting(ResponsePhoto::getImageKey).containsExactly("old.jpg", "new.jpg");
        verify(fileService, never()).deleteImage(any(), any());
    }

    @Test
    void aSixthPhotoIsRefusedBeforeAnyFileIsStored() throws Exception {
        QuizItem openItem = open(101L, 30);
        QuizAttempt attempt = attempt(50L, student);
        ItemResponse full = new ItemResponse(attempt, openItem);
        for (int page = 1; page <= ItemResponse.MAX_PHOTOS; page++) {
            full.addPhoto("p" + page + ".jpg", java.time.Instant.EPOCH);
        }
        when(attemptRepository.findByIdForUpdate(50L)).thenReturn(Optional.of(attempt));
        when(itemRepository.findById(101L)).thenReturn(Optional.of(openItem));
        when(responseRepository.findByAttemptIdAndItemId(50L, 101L)).thenReturn(Optional.of(full));

        assertThatThrownBy(() -> service.uploadOpenPhoto(50L, 101L, image(), EMAIL))
                .isInstanceOf(InvalidQuizException.class)
                .hasMessageContaining("5 poze");
        verify(fileService, never()).uploadImage(any(), any());
    }

    @Test
    void aPageTakenAgainReplacesTheOldOneAndItsFileGoes() throws Exception {
        QuizItem openItem = open(101L, 30);
        QuizAttempt attempt = attempt(50L, student);
        ItemResponse full = new ItemResponse(attempt, openItem);
        for (long page = 1; page <= ItemResponse.MAX_PHOTOS; page++) {
            ReflectionTestUtils.setField(full.addPhoto("p" + page + ".jpg", java.time.Instant.EPOCH), "id", page);
        }
        when(attemptRepository.findByIdForUpdate(50L)).thenReturn(Optional.of(attempt));
        when(itemRepository.findById(101L)).thenReturn(Optional.of(openItem));
        when(responseRepository.findByAttemptIdAndItemId(50L, 101L)).thenReturn(Optional.of(full));
        when(fileService.uploadImage(eq("uploads/quiz-photos"), any())).thenReturn("clara.jpg");

        service.uploadOpenPhoto(50L, 101L, image(), 2L, EMAIL);

        assertThat(full.photoKeys()).containsExactly("p1.jpg", "clara.jpg", "p3.jpg", "p4.jpg", "p5.jpg");
        verify(fileService).deleteImage("uploads/quiz-photos", "p2.jpg"); // no transaction here: deleted at once
    }

    @Test
    void aPageCanBeTakenOffWhileTheAttemptIsOpenAndItsFileGoes() throws Exception {
        QuizItem openItem = open(101L, 30);
        QuizAttempt attempt = attempt(50L, student);
        ItemResponse answer = new ItemResponse(attempt, openItem);
        ReflectionTestUtils.setField(answer.addPhoto("p1.jpg", java.time.Instant.EPOCH), "id", 7L);
        ReflectionTestUtils.setField(answer.addPhoto("p2.jpg", java.time.Instant.EPOCH), "id", 8L);
        when(attemptRepository.findByIdForUpdate(50L)).thenReturn(Optional.of(attempt));
        when(responseRepository.findByAttemptIdAndItemId(50L, 101L)).thenReturn(Optional.of(answer));

        assertThat(service.deleteOpenPhoto(50L, 101L, 7L, EMAIL).photoIds()).containsExactly(8L);
        verify(fileService).deleteImage("uploads/quiz-photos", "p1.jpg"); // no transaction here: deleted at once

        assertThatThrownBy(() -> service.deleteOpenPhoto(50L, 101L, 99L, EMAIL))
                .isInstanceOf(QuizNotFoundException.class);
    }

    @Test
    void anotherStudentCannotTakeOffAPage() {
        User other = withId(new User("altul@scoala.ro", "Altul", Role.STUDENT), 2L);
        when(attemptRepository.findByIdForUpdate(50L)).thenReturn(Optional.of(attempt(50L, other)));

        assertThatThrownBy(() -> service.deleteOpenPhoto(50L, 101L, 7L, EMAIL))
                .isInstanceOf(QuizNotFoundException.class);
        verify(responseRepository, never()).save(any());
    }

    @Test
    void uploadRejectsSingleChoiceItem() throws Exception {
        QuizItem grila = singleChoice(100L, 5);
        QuizAttempt attempt = attempt(50L, student);
        when(attemptRepository.findByIdForUpdate(50L)).thenReturn(Optional.of(attempt));
        when(itemRepository.findById(100L)).thenReturn(Optional.of(grila));

        assertThatThrownBy(() -> service.uploadOpenPhoto(50L, 100L, image(), EMAIL))
                .isInstanceOf(InvalidQuizException.class);
        verify(fileService, never()).uploadImage(any(), any());
    }

    @Test
    void uploadRejectsNonImageFile() throws Exception {
        QuizItem openItem = open(101L, 30);
        QuizAttempt attempt = attempt(50L, student);
        when(attemptRepository.findByIdForUpdate(50L)).thenReturn(Optional.of(attempt));
        when(itemRepository.findById(101L)).thenReturn(Optional.of(openItem));
        MultipartFile pdf = new MockMultipartFile("file", "x.pdf", "application/pdf", "bytes".getBytes());

        // Judged by its content, not its name or type: not a JPEG/PNG, refused before anything is stored.
        assertThatThrownBy(() -> service.uploadOpenPhoto(50L, 101L, pdf, EMAIL))
                .isInstanceOf(ro.mathlms.storage.InvalidImageUploadException.class);
        verify(fileService, never()).uploadImage(any(), any());
    }

    @Test
    void uploadRejectsEmptyFile() throws Exception {
        QuizItem openItem = open(101L, 30);
        QuizAttempt attempt = attempt(50L, student);
        when(attemptRepository.findByIdForUpdate(50L)).thenReturn(Optional.of(attempt));
        when(itemRepository.findById(101L)).thenReturn(Optional.of(openItem));
        MultipartFile empty = new MockMultipartFile("file", "x.jpg", "image/jpeg", new byte[0]);

        assertThatThrownBy(() -> service.uploadOpenPhoto(50L, 101L, empty, EMAIL))
                .isInstanceOf(InvalidQuizException.class);
        verify(fileService, never()).uploadImage(any(), any());
    }

    @Test
    void uploadRejectsOtherStudentsAttempt() {
        User other = withId(new User("altul@scoala.ro", "Altul", Role.STUDENT), 2L);
        QuizAttempt attempt = attempt(50L, other);
        when(attemptRepository.findByIdForUpdate(50L)).thenReturn(Optional.of(attempt));

        assertThatThrownBy(() -> service.uploadOpenPhoto(50L, 101L, image(), EMAIL))
                .isInstanceOf(QuizNotFoundException.class);
    }
    @Test
    void gradeOpenResponse_Success() {
        QuizItem deschis = open(101L, 30);
        QuizAttempt attempt = attempt(50L, student);
        attempt.submit();
        ItemResponse response = new ItemResponse(attempt, deschis);
        response.addPhoto("poza.jpg", java.time.Instant.EPOCH);
        when(attemptRepository.findByIdForUpdate(50L)).thenReturn(Optional.of(attempt));
        when(itemRepository.findById(101L)).thenReturn(Optional.of(deschis));
        when(responseRepository.findByAttemptIdAndItemId(50L, 101L)).thenReturn(Optional.of(response));

        grading.gradeOpenResponse(50L, 101L, 15, null);

        assertThat(response.getAwardedPoints()).isEqualTo(15);
        verify(responseRepository).save(response);
    }

    // --- F1: grading is journalled ---

    private ItemResponse submittedResponse(QuizItem item) {
        QuizAttempt attempt = attempt(50L, student);
        attempt.submit();
        ItemResponse response = new ItemResponse(attempt, item);
        response.addPhoto("poza.jpg", java.time.Instant.EPOCH);
        when(attemptRepository.findByIdForUpdate(50L)).thenReturn(Optional.of(attempt)); // grading locks the paper
        when(itemRepository.findById(item.getId())).thenReturn(Optional.of(item));
        when(itemRepository.findByQuizIdOrderByPosition(10L)).thenReturn(List.of(singleChoice(100L, 5), item));
        when(responseRepository.findByAttemptIdAndItemId(50L, item.getId())).thenReturn(Optional.of(response));
        return response;
    }

    @Test
    void gradingAnAnswerIsJournalledWithTheQuestionNumberTheTeacherSeesAndTheStudent() {
        submittedResponse(open(101L, 30));

        grading.gradeOpenResponse(50L, 101L, 15, null);

        verify(auditLog).record(new AuditEvent(AuditAction.ANSWER_GRADED, 50L, "Simulare EN · întrebarea 2",
                "15 p din 30", 1L, null));
    }

    @Test
    void changingAGradeIsJournalledAsOldToNewWithTheCommentChange() {
        ItemResponse response = submittedResponse(open(101L, 30));
        response.gradeManual(10);

        grading.gradeOpenResponse(50L, 101L, 22, "Lipsește verificarea.");

        verify(auditLog).record(new AuditEvent(AuditAction.ANSWER_GRADED, 50L, "Simulare EN · întrebarea 2",
                "10 → 22 p din 30, comentariu adăugat", 1L, null));
    }

    @Test
    void savingTheSameGradeAgainWritesNoJournalRow() {
        ItemResponse response = submittedResponse(open(101L, 30));
        response.gradeManual(22, "Bine");

        grading.gradeOpenResponse(50L, 101L, 22, "Bine");

        verify(auditLog, never()).record(any());
    }

    @Test
    void finishingGradingIsJournalledWithTheTotal() {
        QuizItem deschis = open(101L, 30);
        ItemResponse response = submittedResponse(deschis);
        response.gradeManual(22);
        when(responseRepository.findByAttemptId(50L)).thenReturn(List.of(response));
        when(itemRepository.findByQuizIdOrderByPosition(10L)).thenReturn(List.of(deschis));

        grading.finalizeGrading(50L);

        verify(auditLog).record(new AuditEvent(AuditAction.PAPER_GRADED, 50L, "Simulare EN", "22 p din 30", 1L, null));
    }

    private QuizAttempt gradedPaper(int score, QuizItem... items) {
        QuizAttempt attempt = attempt(50L, student);
        attempt.submit();
        attempt.markGraded(score);
        when(attemptRepository.findByIdForUpdate(50L)).thenReturn(Optional.of(attempt));
        when(attemptRepository.findById(50L)).thenReturn(Optional.of(attempt));
        when(itemRepository.findByQuizIdOrderByPosition(10L)).thenReturn(List.of(items));
        return attempt;
    }

    @Test
    void reopeningAPaperPutsItBackInTheQueueAndTheJournalKeepsTheGradeTakenBack() {
        QuizAttempt attempt = gradedPaper(22, open(101L, 30));

        grading.reopenGrading(50L);

        assertThat(attempt.getStatus()).isEqualTo(QuizAttemptStatus.SUBMITTED);
        assertThat(attempt.getScore()).isNull();
        verify(attemptRepository).save(attempt);
        verify(auditLog).record(new AuditEvent(AuditAction.PAPER_REOPENED, 50L, "Simulare EN",
                "nota retrasă: 22 p din 30", 1L, null));
    }

    @Test
    void reopeningDropsTheCachedGradesWithoutTellingAnyoneOfANewResult() {
        gradedPaper(22, open(101L, 30));

        grading.reopenGrading(50L);

        verify(cacheEvictor).evict(CacheNames.PROGRESS, EMAIL);
        verify(cacheEvictor).evict(CacheNames.QUIZ_STATS, 10L);
        verify(resultNotifier, never()).resultGraded(any());
    }

    @Test
    void aReopenedPaperGetsItsCorrectedGradeWhenFinalisedAgain() {
        QuizItem deschis = open(101L, 30);
        QuizAttempt attempt = gradedPaper(22, deschis);
        ItemResponse response = new ItemResponse(attempt, deschis);
        response.gradeManual(22);
        when(itemRepository.findById(101L)).thenReturn(Optional.of(deschis));
        when(responseRepository.findByAttemptIdAndItemId(50L, 101L)).thenReturn(Optional.of(response));
        when(responseRepository.findByAttemptId(50L)).thenReturn(List.of(response));

        grading.reopenGrading(50L);
        grading.gradeOpenResponse(50L, 101L, 25, null);
        grading.finalizeGrading(50L);

        assertThat(attempt.getStatus()).isEqualTo(QuizAttemptStatus.GRADED);
        assertThat(attempt.getScore()).isEqualTo(25);
        verify(resultNotifier).resultGraded(attempt);
    }

    @Test
    void aTestOfGrileOnlyHasNothingToReopen() {
        QuizAttempt attempt = gradedPaper(5, singleChoice(100L, 5));

        assertThatThrownBy(() -> grading.reopenGrading(50L))
                .isInstanceOf(InvalidQuizException.class)
                .hasMessageContaining("doar grile");
        assertThat(attempt.getStatus()).isEqualTo(QuizAttemptStatus.GRADED);
    }

    @Test
    void onlyAGradedPaperCanBeReopened() {
        QuizAttempt attempt = attempt(50L, student);
        attempt.submit();
        when(attemptRepository.findByIdForUpdate(50L)).thenReturn(Optional.of(attempt));

        assertThatThrownBy(() -> grading.reopenGrading(50L))
                .isInstanceOf(InvalidQuizException.class)
                .hasMessageContaining("notată");
        verify(auditLog, never()).record(any());
    }

    @Test
    void reopeningAnUnknownPaperIsNotFound() {
        when(attemptRepository.findByIdForUpdate(404L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> grading.reopenGrading(404L)).isInstanceOf(QuizNotFoundException.class);
    }

    @Test
    void theWholePaperCommentIsJournalledOnlyWhenItChanges() {
        submittedResponse(open(101L, 30));

        grading.commentOnAttempt(50L, "Lucrare îngrijită.");
        grading.commentOnAttempt(50L, "Lucrare îngrijită.");

        verify(auditLog).record(new AuditEvent(AuditAction.PAPER_COMMENTED, 50L, "Simulare EN", "comentariu adăugat",
                1L, null));
    }

    @Test
    void gradeOpenResponseRejectsMorePointsThanTheItemIsWorth() {
        QuizItem deschis = open(101L, 30);
        QuizAttempt attempt = attempt(50L, student);
        attempt.submit();
        when(attemptRepository.findByIdForUpdate(50L)).thenReturn(Optional.of(attempt));
        when(itemRepository.findById(101L)).thenReturn(Optional.of(deschis));

        assertThatThrownBy(() -> grading.gradeOpenResponse(50L, 101L, 31, null))
                .isInstanceOf(InvalidQuizException.class)
                .hasMessageContaining("30");
        verify(responseRepository, never()).save(any());
    }

    @Test
    void gradeOpenResponseRejectsItemFromAnotherQuiz() {
        Quiz other = published(withId(new Quiz("Alt quiz", null), 11L));
        QuizItem foreign = withId(new QuizItem(other, 1, QuizItemType.OPEN, "s", 30, null), 200L);
        QuizAttempt attempt = attempt(50L, student);
        attempt.submit();
        when(attemptRepository.findByIdForUpdate(50L)).thenReturn(Optional.of(attempt));
        when(itemRepository.findById(200L)).thenReturn(Optional.of(foreign));

        assertThatThrownBy(() -> grading.gradeOpenResponse(50L, 200L, 5, null))
                .isInstanceOf(InvalidQuizException.class)
                .hasMessage("Întrebarea nu e din acest test.");
        verify(responseRepository, never()).save(any());
    }

    // --- getResult (Q8) ---

    @Test
    void getResultRevealsCorrectAnswerBaremAndScore() {
        QuizItem grila = singleChoice(100L, 5);
        QuizOption correct = option(grila, 1000L, true);
        QuizItem deschis = withId(new QuizItem(quiz, 2, QuizItemType.OPEN, "Rezolvă", 30, "barem-x"), 101L);
        QuizAttempt attempt = attempt(50L, student);
        attempt.submit();
        attempt.markGraded(5);
        ItemResponse r1 = new ItemResponse(attempt, grila);
        r1.answerSingleChoice(correct);
        r1.gradeAuto(true, 5);
        when(attemptRepository.findById(50L)).thenReturn(Optional.of(attempt));
        when(itemRepository.findByQuizIdOrderByPosition(10L)).thenReturn(List.of(grila, deschis));
        when(responseRepository.findByAttemptId(50L)).thenReturn(List.of(r1));
        when(optionRepository.findByItemIdInOrderByItemIdAscPositionAsc(List.of(100L, 101L))).thenReturn(List.of(correct));

        AttemptResultViewDto view = service.getResult(50L, EMAIL);

        assertThat(view.finalScore()).isEqualTo(5);
        assertThat(view.maxScore()).isEqualTo(35);
        assertThat(view.status()).isEqualTo(QuizAttemptStatus.GRADED);
        ItemResultDto grView = view.items().get(0);
        assertThat(grView.correctOptionText()).isEqualTo("opt");
        assertThat(grView.selectedOptionText()).isEqualTo("opt");
        assertThat(grView.selectedOptionLetter()).isEqualTo("a");
        assertThat(grView.correctOptionLetter()).isEqualTo("a");
        assertThat(grView.correct()).isTrue();
        assertThat(grView.awardedPoints()).isEqualTo(5);
        ItemResultDto openView = view.items().get(1);
        assertThat(openView.barem()).isEqualTo("barem-x");
        assertThat(openView.photoUploaded()).isFalse();
    }

    @Test
    void getResultUsesTheAttemptQuestionAndOptionOrder() {
        quiz.shuffle(true, true);
        List<QuizItem> items = java.util.stream.IntStream.rangeClosed(1, 8)
                .mapToObj(position -> withId(new QuizItem(quiz, position,
                        position == 1 ? QuizItemType.SINGLE_CHOICE : QuizItemType.OPEN,
                        "Întrebarea " + position, 1, null), position))
                .toList();
        QuizItem grid = items.get(0);
        List<QuizOption> teacherOptions = List.of(
                withId(new QuizOption(grid, 1, "opțiunea 1", true), 1001L),
                withId(new QuizOption(grid, 2, "opțiunea 2", false), 1002L),
                withId(new QuizOption(grid, 3, "opțiunea 3", false), 1003L),
                withId(new QuizOption(grid, 4, "opțiunea 4", false), 1004L));
        QuizOption selected = teacherOptions.get(1);
        QuizAttempt attempt = attempt(60L, student);
        attempt.submit();
        attempt.markGraded(0);
        ItemResponse response = new ItemResponse(attempt, grid);
        response.answerSingleChoice(selected);
        response.gradeAuto(false, 0);

        when(attemptRepository.findById(60L)).thenReturn(Optional.of(attempt));
        when(itemRepository.findByQuizIdOrderByPosition(10L)).thenReturn(items);
        when(responseRepository.findByAttemptId(60L)).thenReturn(List.of(response));
        when(optionRepository.findByItemIdInOrderByItemIdAscPositionAsc(any())).thenReturn(teacherOptions);

        AttemptResultViewDto view = service.getResult(60L, EMAIL);

        List<QuizItem> attemptItems = AttemptOrder.items(attempt, items);
        assertThat(attemptItems).isNotEqualTo(items);
        assertThat(view.items()).extracting(ItemResultDto::itemId)
                .containsExactlyElementsOf(attemptItems.stream().map(QuizItem::getId).toList());

        List<QuizOption> attemptOptions = AttemptOrder.options(attempt, grid.getId(), teacherOptions);
        assertThat(attemptOptions).isNotEqualTo(teacherOptions);
        ItemResultDto gridResult = view.items().stream().filter(item -> item.itemId().equals(grid.getId()))
                .findFirst().orElseThrow();
        assertThat(gridResult.selectedOptionLetter())
                .isEqualTo(String.valueOf((char) ('a' + attemptOptions.indexOf(selected))));
        assertThat(gridResult.correctOptionLetter())
                .isEqualTo(String.valueOf((char) ('a' + attemptOptions.indexOf(teacherOptions.get(0)))));
    }

    @Test
    void getResultRejectsInProgressAttempt() {
        QuizAttempt attempt = attempt(50L, student); // still IN_PROGRESS
        when(attemptRepository.findById(50L)).thenReturn(Optional.of(attempt));

        assertThatThrownBy(() -> service.getResult(50L, EMAIL))
                .isInstanceOf(InvalidQuizException.class);
    }

    @Test
    void getResultRejectsOtherStudentsAttempt() {
        User other = withId(new User("altul@scoala.ro", "Altul", Role.STUDENT), 2L);
        QuizAttempt attempt = attempt(50L, other);
        attempt.submit();
        when(attemptRepository.findById(50L)).thenReturn(Optional.of(attempt));

        // 404, like an id that does not exist: a guessed id must not confirm the attempt is there (project rule, §0.4)
        assertThatThrownBy(() -> service.getResult(50L, EMAIL))
                .isInstanceOf(QuizNotFoundException.class);
    }

    @Test
    void gradeOpenResponseRejectsSingleChoiceItem() {
        QuizItem grila = singleChoice(100L, 5);
        QuizAttempt attempt = attempt(50L, student);
        attempt.submit();
        when(attemptRepository.findByIdForUpdate(50L)).thenReturn(Optional.of(attempt));
        when(itemRepository.findById(100L)).thenReturn(Optional.of(grila));

        assertThatThrownBy(() -> grading.gradeOpenResponse(50L, 100L, 5, null))
                .isInstanceOf(InvalidQuizException.class);
    }

    @Test
    void gradeOpenResponse_FailsIfNotSubmitted() {
        // Arrange
        QuizAttempt attempt = mock(QuizAttempt.class);
        when(attempt.getStatus()).thenReturn(QuizAttemptStatus.IN_PROGRESS); // Greșit pentru corectură
        when(attemptRepository.findByIdForUpdate(1L)).thenReturn(Optional.of(attempt));

        // Act & Assert
        assertThatThrownBy(() -> grading.gradeOpenResponse(1L, 2L, 15, null))
                .isInstanceOf(InvalidQuizException.class)
                .hasMessage("Elevul nu a predat încă lucrarea.");
    }

    @Test
    void finalizeGrading_Success() {
        // Arrange
        Quiz quiz = mock(Quiz.class);
        when(quiz.getId()).thenReturn(99L);

        QuizAttempt attempt = mock(QuizAttempt.class);
        when(attempt.getStatus()).thenReturn(QuizAttemptStatus.SUBMITTED);
        when(attempt.getQuiz()).thenReturn(quiz);
        when(attempt.getStudent()).thenReturn(student);
        when(attemptRepository.findByIdForUpdate(1L)).thenReturn(Optional.of(attempt));

        QuizItem item = mock(QuizItem.class);
        when(item.getId()).thenReturn(2L);
        when(item.getType()).thenReturn(QuizItemType.OPEN);
        when(itemRepository.findByQuizIdOrderByPosition(99L)).thenReturn(List.of(item));

        ItemResponse response = mock(ItemResponse.class);
        when(response.getItem()).thenReturn(item);
        when(response.getAwardedPoints()).thenReturn(15); // Corectat
        when(responseRepository.findByAttemptId(1L)).thenReturn(List.of(response));

        // Act
        grading.finalizeGrading(1L);

        // Assert
        verify(attempt).markGraded(15);
        verify(attemptRepository).save(attempt);
        // the grade changes the student's progress and the quiz's statistics
        verify(cacheEvictor).evict(CacheNames.PROGRESS, EMAIL);
        verify(cacheEvictor).evict(CacheNames.QUIZ_STATS, 99L);
        verify(resultNotifier).resultGraded(attempt);
    }

    @Test
    void finalizeGrading_FailsIfOpenItemNotGraded() {
        // Arrange
        Quiz quiz = mock(Quiz.class);
        when(quiz.getId()).thenReturn(99L);

        QuizAttempt attempt = mock(QuizAttempt.class);
        when(attempt.getStatus()).thenReturn(QuizAttemptStatus.SUBMITTED);
        when(attempt.getQuiz()).thenReturn(quiz);
        when(attemptRepository.findByIdForUpdate(1L)).thenReturn(Optional.of(attempt));

        QuizItem item = mock(QuizItem.class);
        when(item.getId()).thenReturn(2L);
        when(item.getType()).thenReturn(QuizItemType.OPEN);
        when(itemRepository.findByQuizIdOrderByPosition(99L)).thenReturn(List.of(item));

        ItemResponse response = mock(ItemResponse.class);
        when(response.getItem()).thenReturn(item);
        when(response.getAwardedPoints()).thenReturn(null); // NECorectat!
        when(responseRepository.findByAttemptId(1L)).thenReturn(List.of(response));

        // Act & Assert
        assertThatThrownBy(() -> grading.finalizeGrading(1L))
                .isInstanceOf(InvalidQuizException.class)
                .hasMessage("Întrebarea 1 nu a fost corectată încă."); // its number on the paper, not its id
    }

    // --- Q9: resume restores saved answers + "my attempts" ---

    @Test
    void startReturnsSavedAnswersWhenResuming() {
        QuizItem grila = singleChoice(100L, 5);
        QuizOption chosen = option(grila, 1000L, false);
        QuizItem deschis = open(101L, 30);
        QuizAttempt existing = attempt(50L, student);
        ItemResponse r1 = new ItemResponse(existing, grila);
        r1.answerSingleChoice(chosen);
        ItemResponse r2 = new ItemResponse(existing, deschis);
        r2.addPhoto("poza.jpg", java.time.Instant.EPOCH);
        when(userRepository.findByEmail(EMAIL)).thenReturn(Optional.of(student));
        when(quizRepository.findById(10L)).thenReturn(Optional.of(quiz));
        when(attemptRepository.findByQuizIdAndStudentIdAndStatusAndMode(10L, 1L, QuizAttemptStatus.IN_PROGRESS, AttemptMode.TEST))
                .thenReturn(Optional.of(existing));
        when(itemRepository.findByQuizIdOrderByPosition(10L)).thenReturn(List.of(grila, deschis));
        when(responseRepository.findByAttemptId(50L)).thenReturn(List.of(r1, r2));

        StartedAttemptDto dto = service.startAttempt(10L, EMAIL);

        assertThat(dto.answers()).hasSize(2);
        assertThat(dto.answers().get(0).itemId()).isEqualTo(100L);
        assertThat(dto.answers().get(0).selectedOptionId()).isEqualTo(1000L);
        assertThat(dto.answers().get(1).itemId()).isEqualTo(101L);
        assertThat(dto.answers().get(1).photoUploaded()).isTrue();
    }

    @Test
    void listMyAttemptsMapsTheStudentsAttempts() {
        QuizAttempt graded = attempt(50L, student);
        graded.submit();
        graded.markGraded(7);
        when(userRepository.findByEmail(EMAIL)).thenReturn(Optional.of(student));
        when(attemptRepository.findByStudentIdOrderByStartedAtDesc(1L)).thenReturn(List.of(graded));

        List<MyAttemptDto> mine = service.listMyAttempts(EMAIL);

        assertThat(mine).singleElement().satisfies(dto -> {
            assertThat(dto.attemptId()).isEqualTo(50L);
            assertThat(dto.quizTitle()).isEqualTo("Simulare EN");
            assertThat(dto.status()).isEqualTo(QuizAttemptStatus.GRADED);
            assertThat(dto.score()).isEqualTo(7);
            assertThat(dto.submittedAt()).isNotNull();
        });
    }

    @Test
    void listMyAttemptsGivesAnOpenTimedTestItsDeadlineAndTheServersClock() {
        quiz.changeTimeLimit(120);
        java.time.Instant startedAt = java.time.Instant.parse("2026-11-06T11:45:00Z");
        QuizAttempt open = withId(new QuizAttempt(quiz, student, startedAt, AttemptMode.TEST), 51L);
        QuizAttempt handedIn = withId(new QuizAttempt(quiz, student, startedAt.minusSeconds(86_400), AttemptMode.TEST), 50L);
        handedIn.submit();
        handedIn.markGraded(7);
        when(userRepository.findByEmail(EMAIL)).thenReturn(Optional.of(student));
        when(attemptRepository.findByStudentIdOrderByStartedAtDesc(1L)).thenReturn(List.of(open, handedIn));
        java.time.Instant before = java.time.Instant.now();

        List<MyAttemptDto> mine = service.listMyAttempts(EMAIL);

        // The clock keeps running while the student is away: the lists must be able to say how long is left.
        assertThat(mine.get(0).deadlineAt()).isEqualTo(startedAt.plusSeconds(120 * 60));
        assertThat(mine.get(0).serverNow()).isBetween(before, java.time.Instant.now());
        assertThat(mine.get(1).deadlineAt()).as("a handed-in test has no clock any more").isNull();
    }

    // --- Q10: teacher grading views ---

    @Test
    void listForGradingMapsTheQueue() {
        QuizAttempt submitted = attempt(50L, student);
        submitted.submit();
        when(attemptRepository.findByStatusForGrading(QuizAttemptStatus.SUBMITTED))
                .thenReturn(List.of(submitted));

        List<AdminAttemptSummaryDto> queue = grading.listForGrading(QuizAttemptStatus.SUBMITTED);

        assertThat(queue).singleElement().satisfies(dto -> {
            assertThat(dto.attemptId()).isEqualTo(50L);
            assertThat(dto.studentName()).isEqualTo("Elev Pop");
            assertThat(dto.quizTitle()).isEqualTo("Simulare EN");
            assertThat(dto.status()).isEqualTo(QuizAttemptStatus.SUBMITTED);
        });
    }

    @Test
    void getAttemptForGradingShowsAnswersBaremAndPhotoFlag() {
        QuizItem grila = singleChoice(100L, 5);
        QuizOption wrong = option(grila, 1000L, false);
        QuizOption right = withId(new QuizOption(grila, 1, "corect", true), 1001L);
        QuizItem deschis = withId(new QuizItem(quiz, 2, QuizItemType.OPEN, "Rezolvă", 30, "barem-x"), 101L);
        QuizAttempt attempt = attempt(50L, student);
        ItemResponse r1 = new ItemResponse(attempt, grila);
        r1.answerSingleChoice(wrong);
        r1.gradeAuto(false, 0);
        ItemResponse r2 = new ItemResponse(attempt, deschis);
        r2.addPhoto("poza.jpg", java.time.Instant.EPOCH);
        attempt.submit();
        when(attemptRepository.findById(50L)).thenReturn(Optional.of(attempt));
        when(itemRepository.findByQuizIdOrderByPosition(10L)).thenReturn(List.of(grila, deschis));
        when(responseRepository.findByAttemptId(50L)).thenReturn(List.of(r1, r2));
        when(optionRepository.findByItemIdInOrderByItemIdAscPositionAsc(List.of(100L, 101L))).thenReturn(List.of(wrong, right));

        AdminAttemptDetailDto detail = grading.getAttemptForGrading(50L);

        assertThat(detail.studentName()).isEqualTo("Elev Pop");
        assertThat(detail.maxScore()).isEqualTo(35);
        assertThat(detail.items()).hasSize(2);
        assertThat(detail.items().get(0).selectedOptionText()).isEqualTo("opt");
        assertThat(detail.items().get(0).correctOptionText()).isEqualTo("corect");
        // The letters as on the paper test: the wrong pick was a), the right answer b).
        assertThat(detail.items().get(0).selectedOptionLetter()).isEqualTo("a");
        assertThat(detail.items().get(0).correctOptionLetter()).isEqualTo("b");
        assertThat(detail.items().get(0).correct()).isFalse();
        assertThat(detail.items().get(1).itemId()).isEqualTo(101L);
        assertThat(detail.items().get(1).barem()).isEqualTo("barem-x");
        assertThat(detail.items().get(1).photoUploaded()).isTrue();
        assertThat(detail.items().get(1).awardedPoints()).isNull();
    }

    @Test
    void getAttemptForGradingLetsTheTeacherAnswerWhyWrongFromThePaper() {
        ExplanationRequests requests = org.mockito.Mockito.mock(ExplanationRequests.class);
        ro.mathlms.enchapter.LessonLinks lessons = org.mockito.Mockito.mock(ro.mathlms.enchapter.LessonLinks.class);
        service.useExplanations(requests, lessons);
        QuizItem asked = singleChoice(100L, 5);
        QuizOption wrongAsked = option(asked, 1000L, false);
        QuizOption rightAsked = withId(new QuizOption(asked, 1, "corect", true), 1001L);
        QuizItem explained = singleChoice(102L, 5);
        QuizOption wrongExplained = option(explained, 1020L, false);
        wrongExplained.explainMistake("Ai adunat numitorii.");
        wrongExplained.tagMisconception(7L);
        QuizOption rightExplained = withId(new QuizOption(explained, 1, "corect", true), 1021L);
        QuizItem good = singleChoice(103L, 5);
        QuizOption rightGood = withId(new QuizOption(good, 0, "corect", true), 1030L);
        QuizAttempt attempt = attempt(50L, student);
        ItemResponse r1 = new ItemResponse(attempt, asked);
        r1.answerSingleChoice(wrongAsked);
        ItemResponse r2 = new ItemResponse(attempt, explained);
        r2.answerSingleChoice(wrongExplained);
        ItemResponse r3 = new ItemResponse(attempt, good);
        r3.answerSingleChoice(rightGood);
        attempt.submit();
        when(attemptRepository.findById(50L)).thenReturn(Optional.of(attempt));
        when(itemRepository.findByQuizIdOrderByPosition(10L)).thenReturn(List.of(asked, explained, good));
        when(responseRepository.findByAttemptId(50L)).thenReturn(List.of(r1, r2, r3));
        when(optionRepository.findByItemIdInOrderByItemIdAscPositionAsc(List.of(100L, 102L, 103L)))
                .thenReturn(List.of(wrongAsked, rightAsked, wrongExplained, rightExplained, rightGood));
        when(requests.countsForQuiz(10L)).thenReturn(java.util.Map.of(1000L, 2));
        when(lessons.ofId(any(), any())).thenReturn(Optional.empty());

        AdminAttemptDetailDto detail = grading.getAttemptForGrading(50L);

        // asked about, not explained yet: the option to explain and the 2 students waiting
        assertThat(detail.items().get(0).selectedOptionId()).isEqualTo(1000L);
        assertThat(detail.items().get(0).mistake()).isNull();
        assertThat(detail.items().get(0).explanationRequests()).isEqualTo(2);
        assertThat(detail.items().get(0).misconceptionId()).isNull();
        // explained already: the teacher sees what the student sees, and the typical mistake it gives away (V118)
        assertThat(detail.items().get(1).selectedOptionId()).isEqualTo(1020L);
        assertThat(detail.items().get(1).mistake()).isEqualTo("Ai adunat numitorii.");
        assertThat(detail.items().get(1).explanationRequests()).isZero();
        assertThat(detail.items().get(1).misconceptionId()).isEqualTo(7L);
        // a right answer has nothing to explain
        assertThat(detail.items().get(2).selectedOptionId()).isNull();
        assertThat(detail.items().get(2).mistake()).isNull();
        assertThat(detail.items().get(2).misconceptionId()).isNull();
    }

    @Test
    void getAttemptForGradingRejectsInProgressAttempt() {
        QuizAttempt attempt = attempt(50L, student); // still IN_PROGRESS
        when(attemptRepository.findById(50L)).thenReturn(Optional.of(attempt));

        assertThatThrownBy(() -> grading.getAttemptForGrading(50L))
                .isInstanceOf(InvalidQuizException.class);
    }
}
