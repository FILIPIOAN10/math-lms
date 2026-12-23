package ro.mathlms.quiz;

import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;
import org.springframework.test.util.ReflectionTestUtils;
import ro.mathlms.audit.AuditAction;
import ro.mathlms.audit.AuditEvent;
import ro.mathlms.audit.AuditLog;
import ro.mathlms.cache.AfterCommitCacheEvictor;
import ro.mathlms.cache.CacheNames;
import ro.mathlms.content.SchoolClass;
import ro.mathlms.content.SchoolClassRepository;
import ro.mathlms.quiz.QuizDtos.ItemDto;
import ro.mathlms.teaching.TeacherScope;

import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class QuizAdminServiceTest {

    private final QuizRepository quizRepository = mock(QuizRepository.class);
    private final QuizItemRepository itemRepository = mock(QuizItemRepository.class);
    private final QuizOptionRepository optionRepository = mock(QuizOptionRepository.class);
    private final QuizItemHintRepository hintRepository = mock(QuizItemHintRepository.class);
    private final SchoolClassRepository schoolClassRepository = mock(SchoolClassRepository.class);
    private final ro.mathlms.content.ChapterRepository chapterRepository = mock(ro.mathlms.content.ChapterRepository.class);
    private final ro.mathlms.content.ExerciseRepository exerciseRepository = mock(ro.mathlms.content.ExerciseRepository.class);
    private final AfterCommitCacheEvictor cacheEvictor = mock(AfterCommitCacheEvictor.class);
    private final AuditLog auditLog = mock(AuditLog.class);
    private final UnfinishedAttempts unfinishedAttempts = mock(UnfinishedAttempts.class);
    private final QuizAdminService service =
            new QuizAdminService(quizRepository, itemRepository, optionRepository, hintRepository, schoolClassRepository,
                    chapterRepository, exerciseRepository, cacheEvictor, mock(QuestionImageService.class), auditLog,
                    mock(QuizItemPartRepository.class), NoEnChapterLinks.create(),
                    unfinishedAttempts, new TeacherScope(null, org.mockito.Mockito.mock(ro.mathlms.audit.SecurityAuditLog.class)),
                    mock(DeletedQuestionPurger.class));
    private final QuizItemService items = new QuizItemService(itemRepository, optionRepository, hintRepository,
            mock(QuizItemPartRepository.class), NoEnChapterLinks.create(), cacheEvictor, auditLog,
            new TeacherScope(null, org.mockito.Mockito.mock(ro.mathlms.audit.SecurityAuditLog.class)),
            java.time.Clock.fixed(java.time.Instant.parse("2026-12-03T10:00:00Z"), java.time.ZoneOffset.UTC), service);

    private final Quiz quiz = new Quiz("Simulare EN", null);

    /** A test without a chapter tag or a limit on attempts. */
    private static QuizSettings settings(String title, String description, Long classId, Integer minutes,
                                         boolean practice) {
        return new QuizSettings(title, description, classId, minutes, practice, null, null);
    }
    private final SchoolClass ninth = new SchoolClass("Clasa a 9-a", null);

    @Test
    void changingItemsDropsTheStatsAndProgressCaches() {
        when(quizRepository.findById(1L)).thenReturn(Optional.of(quiz));
        when(itemRepository.save(any(QuizItem.class))).thenAnswer(i -> i.getArgument(0));

        items.addItem(1L, new ItemRequest(QuizItemType.OPEN, 1, "deschis", 10, null, null));

        verify(cacheEvictor).evictAll(CacheNames.QUIZ_STATS);
        verify(cacheEvictor).evictAll(CacheNames.PROGRESS);
    }

    @Test
    void createQuizWithoutClassIsForEveryone() {
        when(quizRepository.save(any(Quiz.class))).thenAnswer(i -> i.getArgument(0));

        Quiz created = service.createQuiz(settings("Simulare EN", "d", null, null, false));

        assertThat(created.getSchoolClass()).isNull();
        verify(schoolClassRepository, never()).findById(any());
    }

    @Test
    void createQuizAssignsTheChosenClass() {
        when(schoolClassRepository.findById(5L)).thenReturn(Optional.of(ninth));
        when(quizRepository.save(any(Quiz.class))).thenAnswer(i -> i.getArgument(0));

        Quiz created = service.createQuiz(settings("Simulare EN", "d", 5L, null, false));

        assertThat(created.getSchoolClass()).isSameAs(ninth);
    }

    @Test
    void createQuizRejectsAnUnknownClass() {
        when(schoolClassRepository.findById(404L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.createQuiz(settings("Simulare EN", "d", 404L, null, false)))
                .isInstanceOf(QuizNotFoundException.class);
        verify(quizRepository, never()).save(any());
    }

    @Test
    void updateQuizCanMoveItToAnotherClassAndBackToEveryone() {
        when(quizRepository.findById(1L)).thenReturn(Optional.of(quiz));
        when(schoolClassRepository.findById(5L)).thenReturn(Optional.of(ninth));
        when(quizRepository.save(any(Quiz.class))).thenAnswer(i -> i.getArgument(0));

        assertThat(service.updateQuiz(1L, settings("Nou", "d", 5L, null, false)).getSchoolClass()).isSameAs(ninth);
        assertThat(service.updateQuiz(1L, settings("Nou", "d", null, null, false)).getSchoolClass()).isNull();
    }

    @Test
    void theDetailLoadsOptionsHintsAndRequirementsOncePerQuizNotOncePerQuestion() {
        QuizItem first = new QuizItem(quiz, 1, QuizItemType.SINGLE_CHOICE, "1 + 1 = ?", 5, null);
        QuizItem second = new QuizItem(quiz, 2, QuizItemType.SINGLE_CHOICE, "2 + 2 = ?", 5, null);
        ReflectionTestUtils.setField(first, "id", 100L);
        ReflectionTestUtils.setField(second, "id", 101L);
        QuizOption firstRight = new QuizOption(first, 1, "2", true);
        QuizOption secondRight = new QuizOption(second, 1, "4", true);
        QuizItemHint hint = new QuizItemHint(second, 1, "Numără pe degete.");
        when(quizRepository.findById(1L)).thenReturn(Optional.of(quiz));
        when(itemRepository.findByQuizIdOrderByPosition(1L)).thenReturn(List.of(first, second));
        when(optionRepository.findByItemIdInOrderByItemIdAscPositionAsc(List.of(100L, 101L)))
                .thenReturn(List.of(firstRight, secondRight));
        when(hintRepository.findByItemIdInOrderByItemIdAscPositionAsc(List.of(100L, 101L))).thenReturn(List.of(hint));

        List<ItemDto> items = service.getQuizDetail(1L).items();

        assertThat(items.get(0).options()).extracting(o -> o.text()).containsExactly("2");
        assertThat(items.get(0).hints()).isEmpty();
        assertThat(items.get(1).options()).extracting(o -> o.text()).containsExactly("4");
        assertThat(items.get(1).hints()).containsExactly("Numără pe degete.");
        verify(optionRepository, never()).findByItemIdOrderByPosition(any());
        verify(hintRepository, never()).findByItemIdOrderByPosition(any());
    }

    @Test
    void aTeachersListLoadsOnlyTheirOwnTests() {
        Quiz own = new Quiz("Al meu", null);
        when(quizRepository.findByTeacherId(7L)).thenReturn(List.of(own));

        assertThat(service.listQuizzesOwnedBy(7L)).containsExactly(own);
        verify(quizRepository, never()).findAll();
    }

    @Test
    void editingOrDeletingAQuestionLocksTheTestBeforeAskingWhetherStudentsTookIt() {
        // An attempt inserted between "no attempts yet" and replacing the options would point at deleted options:
        // the row lock waits for (or makes wait) any attempt being inserted for this test.
        ReflectionTestUtils.setField(quiz, "id", 1L);
        QuizItem open = new QuizItem(quiz, 1, QuizItemType.OPEN, "x", 5, "barem");
        when(itemRepository.findById(9L)).thenReturn(Optional.of(open));

        items.updateItem(9L, new ItemRequest(QuizItemType.OPEN, 1, "x", 5, "barem", List.of()));
        InOrder update = inOrder(quizRepository);
        update.verify(quizRepository).lockForEdit(1L);
        update.verify(quizRepository, atLeastOnce()).countAttempts(1L);

        clearInvocations(quizRepository);
        items.deleteItem(9L);
        InOrder delete = inOrder(quizRepository);
        delete.verify(quizRepository).lockForEdit(1L);
        delete.verify(quizRepository, atLeastOnce()).countAttempts(1L);
    }

    @Test
    void theDetailSaysWhetherStudentsTookTheTest() {
        when(quizRepository.findById(1L)).thenReturn(Optional.of(quiz));

        when(quizRepository.countAttempts(1L)).thenReturn(0L);
        assertThat(service.getQuizDetail(1L).taken()).isFalse();

        when(quizRepository.countAttempts(1L)).thenReturn(1L);
        assertThat(service.getQuizDetail(1L).taken()).isTrue();
    }

    @Test
    void activityCountsWhoIsWritingAndTheHomeworkClasses() {
        when(quizRepository.findById(1L)).thenReturn(Optional.of(quiz));
        when(quizRepository.countStudentsWriting(1L)).thenReturn(3L);
        when(quizRepository.countHomeworkClasses(1L)).thenReturn(2L);

        assertThat(service.getActivity(1L)).isEqualTo(new QuizDtos.QuizActivityDto(3, 2));
    }

    @Test
    void activityOfAnUnknownQuizIsNotFound() {
        when(quizRepository.findById(404L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.getActivity(404L)).isInstanceOf(QuizNotFoundException.class);
    }

    @Test
    void getQuizThrowsWhenMissing() {
        when(quizRepository.findById(404L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.getQuiz(404L))
                .isInstanceOf(QuizNotFoundException.class);
    }

    @Test
    void addSingleChoiceItemSavesItemAndOptions() {
        when(quizRepository.findById(1L)).thenReturn(Optional.of(quiz));
        when(itemRepository.save(any(QuizItem.class))).thenAnswer(i -> i.getArgument(0));
        when(optionRepository.save(any(QuizOption.class))).thenAnswer(i -> i.getArgument(0));

        ItemDto dto = items.addItem(1L, new ItemRequest(
                QuizItemType.SINGLE_CHOICE, 1, "Cât e $2+2$?", 5, null,
                List.of(new OptionRequest(0, "$4$", true), new OptionRequest(1, "$5$", false))));

        assertThat(dto.type()).isEqualTo(QuizItemType.SINGLE_CHOICE);
        assertThat(dto.options()).extracting(QuizDtos.OptionDto::text).containsExactly("$4$", "$5$");
        assertThat(dto.options()).filteredOn(QuizDtos.OptionDto::correct)
                .extracting(QuizDtos.OptionDto::text).containsExactly("$4$");
    }

    @Test
    void addSingleChoiceRejectsFewerThanTwoOptions() {
        when(quizRepository.findById(1L)).thenReturn(Optional.of(quiz));
        when(itemRepository.save(any(QuizItem.class))).thenAnswer(i -> i.getArgument(0));

        assertThatThrownBy(() -> items.addItem(1L, new ItemRequest(
                QuizItemType.SINGLE_CHOICE, 1, "x", 5, null,
                List.of(new OptionRequest(0, "$4$", true)))))
                .isInstanceOf(InvalidQuizException.class);
        verify(optionRepository, never()).save(any());
    }

    @Test
    void addSingleChoiceRejectsTwoCorrectButLetsTheBaremMarkALaterOne() {
        when(quizRepository.findById(1L)).thenReturn(Optional.of(quiz));
        when(itemRepository.save(any(QuizItem.class))).thenAnswer(i -> i.getArgument(0));

        // Two correct.
        assertThatThrownBy(() -> items.addItem(1L, new ItemRequest(
                QuizItemType.SINGLE_CHOICE, 1, "x", 5, null,
                List.of(new OptionRequest(0, "A", true), new OptionRequest(1, "B", true)))))
                .isInstanceOf(InvalidQuizException.class);

        verify(optionRepository, never()).save(any());

        // Zero correct: a grilă read from photos waits for its barem (publishing is what needs the answer).
        when(optionRepository.save(any(QuizOption.class))).thenAnswer(i -> i.getArgument(0));
        items.addItem(1L, new ItemRequest(QuizItemType.SINGLE_CHOICE, 1, "x", 5, null,
                List.of(new OptionRequest(0, "A", false), new OptionRequest(1, "B", false))));
        verify(optionRepository, times(2)).save(any());
    }

    @Test
    void aPublishedTestTakesNoGrilaWithoutItsRightOption() {
        quiz.publish();
        when(quizRepository.findById(1L)).thenReturn(Optional.of(quiz));
        when(itemRepository.save(any(QuizItem.class))).thenAnswer(i -> i.getArgument(0));
        when(optionRepository.save(any(QuizOption.class))).thenAnswer(i -> i.getArgument(0));

        assertThatThrownBy(() -> items.addItem(1L, new ItemRequest(QuizItemType.SINGLE_CHOICE, 1, "x", 5, null,
                List.of(new OptionRequest(0, "A", false), new OptionRequest(1, "B", false)))))
                .isInstanceOf(InvalidQuizException.class).hasMessageContaining("bifează varianta corectă");
        verify(optionRepository, never()).save(any());

        // with the answer ticked it goes in
        items.addItem(1L, new ItemRequest(QuizItemType.SINGLE_CHOICE, 1, "x", 5, null,
                List.of(new OptionRequest(0, "A", true), new OptionRequest(1, "B", false))));
        verify(optionRepository, times(2)).save(any());
    }

    @Test
    void aGrilaWithoutItsRightOptionIsNotCopiedIntoAPublishedTest() {
        quiz.publish();
        when(quizRepository.findById(1L)).thenReturn(Optional.of(quiz));
        QuizItem unanswered = new QuizItem(new Quiz("Ciornă", null), 0, QuizItemType.SINGLE_CHOICE, "x", 5, null);
        org.springframework.test.util.ReflectionTestUtils.setField(unanswered, "id", 77L);
        when(itemRepository.findById(77L)).thenReturn(Optional.of(unanswered));
        when(optionRepository.findByItemIdOrderByPosition(77L)).thenReturn(List.of(
                new QuizOption(unanswered, 0, "A", false), new QuizOption(unanswered, 1, "B", false)));

        assertThatThrownBy(() -> service.importItems(1L, List.of(77L)))
                .isInstanceOf(InvalidQuizException.class).hasMessageContaining("nu are răspunsul corect");
        assertThatThrownBy(() -> service.copyItemInto(77L, 1L, 0))
                .isInstanceOf(InvalidQuizException.class);
        verify(itemRepository, never()).save(any());
    }

    @Test
    void addOpenItemIgnoresOptions() {
        when(quizRepository.findById(1L)).thenReturn(Optional.of(quiz));
        when(itemRepository.save(any(QuizItem.class))).thenAnswer(i -> i.getArgument(0));

        ItemDto dto = items.addItem(1L, new ItemRequest(
                QuizItemType.OPEN, 3, "Rezolvă.", 30, "barem",
                List.of(new OptionRequest(0, "ignored", false))));

        assertThat(dto.type()).isEqualTo(QuizItemType.OPEN);
        assertThat(dto.options()).isEmpty();
        verify(optionRepository, never()).save(any());
    }

    @Test
    void aDraftQuestionCanChangeItsTypeAndKeepsItsStatement() {
        QuizItem open = new QuizItem(quiz, 1, QuizItemType.OPEN, "Cât face 2 + 2?", 5, "barem");
        when(itemRepository.findById(9L)).thenReturn(Optional.of(open));
        when(optionRepository.save(any(QuizOption.class))).thenAnswer(i -> i.getArgument(0));

        ItemDto dto = items.updateItem(9L, new ItemRequest(QuizItemType.SINGLE_CHOICE, 1, "Cât face 2 + 2?", 5, null,
                List.of(new OptionRequest(0, "4", true), new OptionRequest(1, "5", false))));

        assertThat(dto.type()).isEqualTo(QuizItemType.SINGLE_CHOICE);
        assertThat(open.getType()).isEqualTo(QuizItemType.SINGLE_CHOICE);
        assertThat(dto.statement()).isEqualTo("Cât face 2 + 2?");
        verify(optionRepository, times(2)).save(any());
    }

    @Test
    void leavingNumericForgetsTheNumericAnswer() {
        QuizItem numeric = new QuizItem(quiz, 1, QuizItemType.NUMERIC, "x", 5, null);
        numeric.expectNumber("4");
        when(itemRepository.findById(9L)).thenReturn(Optional.of(numeric));

        items.updateItem(9L, new ItemRequest(QuizItemType.OPEN, 1, "x", 5, "barem", List.of()));

        assertThat(numeric.getType()).isEqualTo(QuizItemType.OPEN);
        assertThat(numeric.getNumericAnswer()).isNull();
    }

    @Test
    void aPublishedQuestionKeepsItsType() {
        quiz.publish();
        QuizItem open = new QuizItem(quiz, 1, QuizItemType.OPEN, "x", 5, null);
        when(itemRepository.findById(9L)).thenReturn(Optional.of(open));

        assertThatThrownBy(() -> items.updateItem(9L, new ItemRequest(
                QuizItemType.SINGLE_CHOICE, 1, "x", 5, null, List.of())))
                .isInstanceOf(InvalidQuizException.class)
                .hasMessageContaining("ciornă");
        assertThat(open.getType()).isEqualTo(QuizItemType.OPEN);
    }

    @Test
    void aTakenDraftQuestionKeepsItsTypeToo() {
        QuizItem open = new QuizItem(quiz, 1, QuizItemType.OPEN, "x", 5, null);
        ReflectionTestUtils.setField(quiz, "id", 1L);
        when(itemRepository.findById(9L)).thenReturn(Optional.of(open));
        when(quizRepository.countAttempts(1L)).thenReturn(1L); // unpublished after students took it

        assertThatThrownBy(() -> items.updateItem(9L, new ItemRequest(
                QuizItemType.SINGLE_CHOICE, 1, "x", 5, null, List.of())))
                .isInstanceOf(InvalidQuizException.class);
    }

    @Test
    void deleteItemOnlyMarksItDeletedSoItCanBeRestored() {
        QuizItem item = new QuizItem(quiz, 1, QuizItemType.SINGLE_CHOICE, "x", 5, null);
        when(itemRepository.findById(9L)).thenReturn(Optional.of(item));

        items.deleteItem(9L);

        assertThat(item.getDeletedAt()).isEqualTo(java.time.Instant.parse("2026-12-03T10:00:00Z"));
        verify(itemRepository).save(item);
        verify(optionRepository, org.mockito.Mockito.never()).deleteByItemId(any());
        verify(itemRepository, org.mockito.Mockito.never()).delete(any());
    }

    @Test
    void createQuizStoresTheTimeLimit() {
        when(quizRepository.save(any(Quiz.class))).thenAnswer(i -> i.getArgument(0));

        Quiz created = service.createQuiz(settings("Simulare EN", "d", null, 45, false));

        assertThat(created.getTimeLimitMinutes()).isEqualTo(45);
    }

    @Test
    void updateQuizCanSetAndClearTheTimeLimit() {
        when(quizRepository.findById(1L)).thenReturn(Optional.of(quiz));
        when(quizRepository.save(any(Quiz.class))).thenAnswer(i -> i.getArgument(0));

        assertThat(service.updateQuiz(1L, settings("Nou", "d", null, 30, false)).getTimeLimitMinutes()).isEqualTo(30);
        assertThat(service.updateQuiz(1L, settings("Nou", "d", null, null, false)).getTimeLimitMinutes()).isNull();
    }

    @Test
    void anOutOfRangeTimeLimitIsRejectedAndNothingIsSaved() {
        assertThatThrownBy(() -> service.createQuiz(settings("Simulare EN", "d", null, 0, false)))
                .isInstanceOf(IllegalArgumentException.class);

        verify(quizRepository, never()).save(any());
    }

    @Test
    void aNewQuizDoesNotAllowPracticeUnlessTheTeacherTicksIt() {
        when(quizRepository.save(any(Quiz.class))).thenAnswer(i -> i.getArgument(0));

        assertThat(service.createQuiz(settings("Simulare EN", "d", null, null, false)).isPracticeAllowed()).isFalse();
        assertThat(service.createQuiz(settings("Simulare EN", "d", null, null, true)).isPracticeAllowed()).isTrue();
    }

    @Test
    void updateQuizCanTurnPracticeOnAndOff() {
        when(quizRepository.findById(1L)).thenReturn(Optional.of(quiz));
        when(quizRepository.save(any(Quiz.class))).thenAnswer(i -> i.getArgument(0));

        assertThat(service.updateQuiz(1L, settings("Nou", "d", null, null, true)).isPracticeAllowed()).isTrue();
        assertThat(service.updateQuiz(1L, settings("Nou", "d", null, null, false)).isPracticeAllowed()).isFalse();
    }

    // --- E3 hints ---

    private ItemRequest openWithHints(List<String> hints) {
        return new ItemRequest(QuizItemType.OPEN, 1, "deschis", 10, null, null, hints);
    }

    @Test
    void anItemsHintsAreStoredInTheOrderGivenWithPositionsFromOne() {
        when(quizRepository.findById(1L)).thenReturn(Optional.of(quiz));
        when(itemRepository.save(any(QuizItem.class))).thenAnswer(i -> i.getArgument(0));
        when(hintRepository.save(any(QuizItemHint.class))).thenAnswer(i -> i.getArgument(0));

        ItemDto dto = items.addItem(1L, openWithHints(List.of("primul", "al doilea")));

        ArgumentCaptor<QuizItemHint> saved = ArgumentCaptor.forClass(QuizItemHint.class);
        verify(hintRepository, org.mockito.Mockito.times(2)).save(saved.capture());
        assertThat(saved.getAllValues()).extracting(QuizItemHint::getPosition).containsExactly(1, 2);
        assertThat(saved.getAllValues()).extracting(QuizItemHint::getText).containsExactly("primul", "al doilea");
        assertThat(dto.hints()).containsExactly("primul", "al doilea");
    }

    @Test
    void anItemWithoutHintsStoresNone() {
        when(quizRepository.findById(1L)).thenReturn(Optional.of(quiz));
        when(itemRepository.save(any(QuizItem.class))).thenAnswer(i -> i.getArgument(0));

        ItemDto dto = items.addItem(1L, new ItemRequest(QuizItemType.OPEN, 1, "deschis", 10, null, null));

        assertThat(dto.hints()).isEmpty();
        verify(hintRepository, never()).save(any());
    }

    @Test
    void moreThanFiveHintsAreRejectedAndNothingIsSaved() {
        when(quizRepository.findById(1L)).thenReturn(Optional.of(quiz));

        assertThatThrownBy(() -> items.addItem(1L, openWithHints(List.of("1", "2", "3", "4", "5", "6"))))
                .isInstanceOf(InvalidQuizException.class);

        verify(itemRepository, never()).save(any());
        verify(hintRepository, never()).save(any());
    }

    @Test
    void aBlankHintIsRejected() {
        when(quizRepository.findById(1L)).thenReturn(Optional.of(quiz));

        assertThatThrownBy(() -> items.addItem(1L, openWithHints(List.of("bun", "  "))))
                .isInstanceOf(InvalidQuizException.class);

        verify(hintRepository, never()).save(any());
    }

    @Test
    void updatingAnItemReplacesItsHintsWholesale() {
        QuizItem existing = new QuizItem(quiz, 1, QuizItemType.OPEN, "deschis", 10, null);
        when(itemRepository.findById(9L)).thenReturn(Optional.of(existing));
        when(hintRepository.save(any(QuizItemHint.class))).thenAnswer(i -> i.getArgument(0));

        ItemDto dto = items.updateItem(9L, openWithHints(List.of("nou")));

        verify(hintRepository).deleteByItemId(any());
        assertThat(dto.hints()).containsExactly("nou");
    }

    @Test
    void deleteQuizRefusesOnceStudentsHandedItInAndPointsAtUnpublish() {
        quiz.publish();
        when(quizRepository.findById(1L)).thenReturn(Optional.of(quiz));
        when(quizRepository.countHandedInAttempts(1L)).thenReturn(2L);

        assertThatThrownBy(() -> service.deleteQuiz(1L))
                .isInstanceOf(QuizInUseException.class)
                .hasMessageContaining("Simulare EN")
                .hasMessageContaining("predat deja 2 încercări")
                .hasMessageContaining("Depublică");
        verify(quizRepository, never()).delete(any(Quiz.class));
        verify(unfinishedAttempts, never()).discard(any());
    }

    @Test
    void anUnpublishedTestWithGradesDoesNotSendTheTeacherToUnpublishAgain() {
        when(quizRepository.findById(1L)).thenReturn(Optional.of(quiz)); // a draft
        when(quizRepository.countHandedInAttempts(1L)).thenReturn(1L);

        assertThatThrownBy(() -> service.deleteQuiz(1L))
                .isInstanceOf(QuizInUseException.class)
                .hasMessageContaining("E deja ciornă")
                .hasMessageNotContaining("Apasă „Depublică”");
        verify(quizRepository, never()).delete(any(Quiz.class));
    }

    @Test
    void aPublishedTestStudentsAreWritingIsUnpublishedFirst() {
        quiz.publish();
        when(quizRepository.findById(1L)).thenReturn(Optional.of(quiz));
        when(quizRepository.countAttempts(1L)).thenReturn(1L);

        assertThatThrownBy(() -> service.deleteQuiz(1L))
                .isInstanceOfSatisfying(QuizBeingTakenException.class, e -> assertThat(e.inProgress()).isEqualTo(1L))
                .hasMessageContaining("1 încercare începută și nepredată")
                .hasMessageContaining("„Depublică”, apoi „Șterge”");
        verify(unfinishedAttempts, never()).discard(any());
        verify(quizRepository, never()).delete(any(Quiz.class));
    }

    @Test
    void anUnpublishedTestGoesWithTheAttemptsNobodyHandedIn() {
        when(quizRepository.findById(1L)).thenReturn(Optional.of(quiz)); // a draft: nobody can finish them
        when(quizRepository.countAttempts(1L)).thenReturn(1L);
        when(unfinishedAttempts.discard(1L)).thenReturn(1);

        service.deleteQuiz(1L);

        org.mockito.InOrder order = org.mockito.Mockito.inOrder(unfinishedAttempts, quizRepository);
        order.verify(unfinishedAttempts).discard(1L);
        order.verify(quizRepository).delete(quiz);
        ArgumentCaptor<AuditEvent> event = ArgumentCaptor.forClass(AuditEvent.class);
        verify(auditLog).record(event.capture());
        assertThat(event.getValue().details()).isEqualTo("cu 1 încercare neterminată");
    }

    @Test
    void deleteQuizRemovesAQuizNobodyTook() {
        when(quizRepository.findById(1L)).thenReturn(Optional.of(quiz));

        service.deleteQuiz(1L);

        verify(quizRepository).delete(quiz);
    }

    // --- M2: moving a quiz that is homework for another class ---

    private final SchoolClass tenth = new SchoolClass("Clasa a 10-a", null);

    @Test
    void movingAQuizToAnotherClassIsRefusedWhileItIsHomeworkForADifferentClass() {
        when(quizRepository.findById(1L)).thenReturn(Optional.of(quiz));
        when(schoolClassRepository.findById(6L)).thenReturn(Optional.of(tenth));
        when(quizRepository.findAssignedClassNamesOtherThan(1L, 6L)).thenReturn(List.of("Clasa a 9-a"));

        assertThatThrownBy(() -> service.updateQuiz(1L, settings("Simulare EN", null, 6L, null, false)))
                .isInstanceOf(QuizInUseException.class)
                .hasMessageContaining("temă pentru Clasa a 9-a")
                .hasMessageContaining("Clasa a 10-a");
        verify(quizRepository, never()).save(any(Quiz.class));
    }

    @Test
    void aQuizThatIsHomeworkCanStillBeOpenedToEveryoneOrKeptOnItsOwnClass() {
        when(quizRepository.findById(1L)).thenReturn(Optional.of(quiz));
        when(schoolClassRepository.findById(5L)).thenReturn(Optional.of(ninth));
        when(quizRepository.findAssignedClassNamesOtherThan(1L, 5L)).thenReturn(List.of());

        service.updateQuiz(1L, settings("Simulare EN", null, null, null, false));
        service.updateQuiz(1L, settings("Simulare EN", null, 5L, null, false));

        verify(quizRepository, org.mockito.Mockito.times(2)).save(quiz);
    }

    // --- a test of a class in the archive ---

    /** „8A” of last year (id 8), as the archive keeps it. */
    private SchoolClass lastYears8A() {
        SchoolClass old = new SchoolClass("8A", null);
        ReflectionTestUtils.setField(old, "id", 8L);
        ReflectionTestUtils.invokeMethod(old, "archive", "8A (2025–2026)", java.time.Instant.EPOCH);
        quiz.assignToClass(old);
        ReflectionTestUtils.setField(quiz, "id", 1L);
        when(quizRepository.findById(1L)).thenReturn(Optional.of(quiz));
        return old;
    }

    @Test
    void aTestOfAnArchivedClassIsNotPublished() {
        lastYears8A();
        when(quizRepository.countAttempts(1L)).thenReturn(0L);
        assertThatThrownBy(() -> service.setPublished(1L, true))
                .isInstanceOf(ro.mathlms.content.ClassArchiveException.class)
                .hasMessageContaining("8A (2025–2026)")
                .hasMessageContaining("Alege-i întâi altă clasă");

        when(quizRepository.countAttempts(1L)).thenReturn(3L);
        assertThatThrownBy(() -> service.setPublished(1L, true))
                .isInstanceOf(ro.mathlms.content.ClassArchiveException.class)
                .hasMessageContaining("copiază-l");
        assertThat(quiz.getStatus()).isEqualTo(QuizStatus.DRAFT);
    }

    @Test
    void aTestOfAnArchivedClassIsStillEditedAndMovesOnlyWhenNobodyTookIt() {
        SchoolClass old = lastYears8A();
        when(quizRepository.save(any(Quiz.class))).thenAnswer(i -> i.getArgument(0));
        when(quizRepository.countAttempts(1L)).thenReturn(3L);

        assertThat(service.updateQuiz(1L, settings("Alt titlu", null, 8L, null, false)).getSchoolClass()).isSameAs(old);
        for (Long elsewhere : new Long[]{5L, null}) {
            assertThatThrownBy(() -> service.updateQuiz(1L, settings("Alt titlu", null, elsewhere, null, false)))
                    .isInstanceOf(ro.mathlms.content.ClassArchiveException.class)
                    .hasMessageContaining("copiază-l");
        }

        when(quizRepository.countAttempts(1L)).thenReturn(0L);
        when(schoolClassRepository.findById(5L)).thenReturn(Optional.of(ninth));
        assertThat(service.updateQuiz(1L, settings("Alt titlu", null, 5L, null, false)).getSchoolClass()).isSameAs(ninth);
    }

    @Test
    void aCopyOfLastYears8ATestIsForThisYears8AOrWaitsWithTheArchivedClass() {
        SchoolClass old = lastYears8A();
        when(quizRepository.save(any(Quiz.class))).thenAnswer(i -> i.getArgument(0));
        SchoolClass now = new SchoolClass("8A", null);
        when(schoolClassRepository.findByName("8A")).thenReturn(Optional.of(now));

        assertThat(service.copyQuiz(1L).getSchoolClass()).isSameAs(now);

        when(schoolClassRepository.findByName("8A")).thenReturn(Optional.empty());
        assertThat(service.copyQuiz(1L).getSchoolClass()).as("nobody sees it by mistake").isSameAs(old);
    }

    // --- M3: a quiz students already took keeps its scoring ---

    private QuizItem lockedChoiceItem() {
        ReflectionTestUtils.setField(quiz, "id", 1L);
        QuizItem item = new QuizItem(quiz, 1, QuizItemType.SINGLE_CHOICE, "Cât e $2+2$?", 2, null);
        ReflectionTestUtils.setField(item, "id", 7L);
        when(itemRepository.findById(7L)).thenReturn(Optional.of(item));
        when(quizRepository.findById(1L)).thenReturn(Optional.of(quiz));
        when(quizRepository.countAttempts(1L)).thenReturn(2L);
        when(optionRepository.findByItemIdOrderByPosition(7L)).thenReturn(List.of(
                new QuizOption(item, 0, "$4$", true), new QuizOption(item, 1, "$5$", false)));
        return item;
    }

    @Test
    void noItemCanBeAddedOnceStudentsHaveAttempts() {
        when(quizRepository.findById(1L)).thenReturn(Optional.of(quiz));
        ReflectionTestUtils.setField(quiz, "id", 1L);
        when(quizRepository.countAttempts(1L)).thenReturn(2L);

        assertThatThrownBy(() -> items.addItem(1L, new ItemRequest(QuizItemType.OPEN, 2, "Demonstrează", 3, null, null)))
                .isInstanceOf(QuizInUseException.class)
                .hasMessageContaining("2 încercări")
                .hasMessageContaining("nu mai poți adăuga");
        verify(itemRepository, never()).save(any(QuizItem.class));
    }

    @Test
    void noItemCanBeDeletedOnceStudentsHaveAttempts() {
        lockedChoiceItem();

        assertThatThrownBy(() -> items.deleteItem(7L))
                .isInstanceOf(QuizInUseException.class)
                .hasMessageContaining("nu mai poți șterge");
        verify(itemRepository, never()).delete(any(QuizItem.class));
    }

    @Test
    void theScoringOfATakenItemCannotChange() {
        lockedChoiceItem();
        List<OptionRequest> same = List.of(new OptionRequest(0, "$4$", true), new OptionRequest(1, "$5$", false));

        assertThatThrownBy(() -> items.updateItem(7L, new ItemRequest(QuizItemType.SINGLE_CHOICE, 1, "Cât e $2+2$?", 5, null, same)))
                .as("points").isInstanceOf(QuizInUseException.class).hasMessageContaining("doar textele");
        assertThatThrownBy(() -> items.updateItem(7L, new ItemRequest(QuizItemType.SINGLE_CHOICE, 1, "Cât e $2+2$?", 2, null,
                List.of(new OptionRequest(0, "$4$", false), new OptionRequest(1, "$5$", true)))))
                .as("correct option").isInstanceOf(QuizInUseException.class);
        assertThatThrownBy(() -> items.updateItem(7L, new ItemRequest(QuizItemType.SINGLE_CHOICE, 1, "Cât e $2+2$?", 2, null,
                List.of(new OptionRequest(0, "$4$", true), new OptionRequest(1, "$5$", false), new OptionRequest(2, "$6$", false)))))
                .as("option count").isInstanceOf(QuizInUseException.class);
        verify(optionRepository, never()).deleteByItemId(any());
    }

    @Test
    void theTextsOfATakenItemCanStillBeCorrectedInPlace() {
        QuizItem item = lockedChoiceItem();
        when(hintRepository.save(any(QuizItemHint.class))).thenAnswer(i -> i.getArgument(0));

        ItemDto dto = items.updateItem(7L, new ItemRequest(QuizItemType.SINGLE_CHOICE, 1, "Cât face $2+2$?", 2, "$2+2=4$",
                List.of(new OptionRequest(0, "$4$ (patru)", true), new OptionRequest(1, "$5$", false)), List.of("Numără pe degete.")));

        assertThat(item.getStatement()).isEqualTo("Cât face $2+2$?");
        assertThat(dto.options()).extracting(QuizDtos.OptionDto::text).containsExactly("$4$ (patru)", "$5$");
        verify(optionRepository, never()).deleteByItemId(any()); // the students' chosen options must keep existing
    }

    // --- F1 journal ---

    @Test
    void correctingATakenQuestionIsJournalledWithWhatChanged() {
        QuizItem item = lockedChoiceItem();
        when(itemRepository.findByQuizIdOrderByPosition(1L)).thenReturn(List.of(item));

        items.updateItem(7L, new ItemRequest(QuizItemType.SINGLE_CHOICE, 1, "Cât face $2+2$?", 2, null,
                List.of(new OptionRequest(0, "$4$ (patru)", true), new OptionRequest(1, "$5$", false))));

        verify(auditLog).record(new AuditEvent(AuditAction.QUESTION_UPDATED, 1L, "Simulare EN · întrebarea 1",
                "enunț, texte variante", null, null));
    }

    @Test
    void reSavingATakenQuestionUnchangedWritesNoJournalRow() {
        lockedChoiceItem();

        items.updateItem(7L, new ItemRequest(QuizItemType.SINGLE_CHOICE, 1, "Cât e $2+2$?", 2, null,
                List.of(new OptionRequest(0, "$4$", true), new OptionRequest(1, "$5$", false))));

        verify(auditLog, never()).record(any());
    }

    @Test
    void aPublishedQuestionsNewPointsAndRightAnswerAreJournalled() {
        ReflectionTestUtils.setField(quiz, "id", 1L);
        quiz.publish();
        QuizItem item = new QuizItem(quiz, 0, QuizItemType.SINGLE_CHOICE, "Cât e $2+2$?", 2, null);
        ReflectionTestUtils.setField(item, "id", 7L);
        when(itemRepository.findById(7L)).thenReturn(Optional.of(item));
        when(itemRepository.findByQuizIdOrderByPosition(1L)).thenReturn(List.of(item));
        when(optionRepository.findByItemIdOrderByPosition(7L)).thenReturn(List.of(
                new QuizOption(item, 0, "$4$", false), new QuizOption(item, 1, "$5$", true)));
        when(optionRepository.save(any(QuizOption.class))).thenAnswer(i -> i.getArgument(0));

        items.updateItem(7L, new ItemRequest(QuizItemType.SINGLE_CHOICE, 0, "Cât e $2+2$?", 3, null,
                List.of(new OptionRequest(0, "$4$", true), new OptionRequest(1, "$5$", false))));

        verify(auditLog).record(new AuditEvent(AuditAction.QUESTION_UPDATED, 1L, "Simulare EN · întrebarea 1",
                "punctaj 2 → 3, răspuns corect", null, null));
    }

    @Test
    void draftingADraftQuizsQuestionsIsNotJournalled() {
        ReflectionTestUtils.setField(quiz, "id", 1L); // DRAFT, nobody took it
        when(quizRepository.findById(1L)).thenReturn(Optional.of(quiz));
        when(itemRepository.save(any(QuizItem.class))).thenAnswer(i -> i.getArgument(0));

        items.addItem(1L, new ItemRequest(QuizItemType.OPEN, 0, "Demonstrează", 3, null, null));

        verify(auditLog, never()).record(any());
    }

    @Test
    void publishingIsJournalledOnlyWhenTheStatusChanges() {
        ReflectionTestUtils.setField(quiz, "id", 1L);
        when(quizRepository.findById(1L)).thenReturn(Optional.of(quiz));
        when(itemRepository.countByQuizId(1L)).thenReturn(3L);

        service.setPublished(1L, true);
        service.setPublished(1L, true); // "Publică și dă ca temă" on a quiz already published

        verify(auditLog).record(AuditEvent.of(AuditAction.QUIZ_PUBLISHED, 1L, "Simulare EN"));
    }

    @Test
    void aQuizEditNamesTheRenameAndTheSettingsThatChanged() {
        ReflectionTestUtils.setField(quiz, "id", 1L);
        when(quizRepository.findById(1L)).thenReturn(Optional.of(quiz));

        service.updateQuiz(1L, settings("Teză", null, null, 50, true));

        verify(auditLog).record(new AuditEvent(AuditAction.QUIZ_UPDATED, 1L, "Teză",
                "fost „Simulare EN”; timp fără limită → 50 min, exersare permisă", null, null));
    }

    // --- M4: an empty quiz cannot reach the students ---

    @Test
    void aQuizWithoutItemsCannotBePublished() {
        ReflectionTestUtils.setField(quiz, "id", 1L);
        when(quizRepository.findById(1L)).thenReturn(Optional.of(quiz));
        when(itemRepository.countByQuizId(1L)).thenReturn(0L);

        assertThatThrownBy(() -> service.setPublished(1L, true))
                .isInstanceOf(InvalidQuizException.class)
                .hasMessageContaining("cel puțin o întrebare");
        assertThat(quiz.getStatus()).isEqualTo(QuizStatus.DRAFT);
    }

    @Test
    void aQuizWithItemsIsPublished() {
        ReflectionTestUtils.setField(quiz, "id", 1L);
        when(quizRepository.findById(1L)).thenReturn(Optional.of(quiz));
        when(itemRepository.countByQuizId(1L)).thenReturn(3L);

        service.setPublished(1L, true);

        assertThat(quiz.getStatus()).isEqualTo(QuizStatus.PUBLISHED);
    }

    @Test
    void theLastItemOfAPublishedQuizCannotBeDeleted() {
        ReflectionTestUtils.setField(quiz, "id", 1L);
        quiz.publish();
        QuizItem only = new QuizItem(quiz, 1, QuizItemType.OPEN, "Demonstrează", 3, null);
        when(itemRepository.findById(7L)).thenReturn(Optional.of(only));
        when(itemRepository.countByQuizId(1L)).thenReturn(1L);

        assertThatThrownBy(() -> items.deleteItem(7L))
                .isInstanceOf(InvalidQuizException.class)
                .hasMessageContaining("Depublică");
        verify(itemRepository, never()).delete(any(QuizItem.class));
    }

    // --- U9: copying a quiz ---

    @Test
    void aCopyIsADraftWithTheSameSettingsItemsOptionsAndHints() {
        ReflectionTestUtils.setField(quiz, "id", 1L);
        quiz.assignToClass(ninth);
        quiz.changeTimeLimit(30);
        quiz.allowPractice(true);
        quiz.publish();
        QuizItem item = new QuizItem(quiz, 1, QuizItemType.SINGLE_CHOICE, "Cât e $2+2$?", 2, "$4$");
        ReflectionTestUtils.setField(item, "id", 7L);
        when(quizRepository.findById(1L)).thenReturn(Optional.of(quiz));
        when(quizRepository.save(any(Quiz.class))).thenAnswer(i -> i.getArgument(0));
        when(itemRepository.findByQuizIdOrderByPosition(1L)).thenReturn(List.of(item));
        when(itemRepository.save(any(QuizItem.class))).thenAnswer(i -> i.getArgument(0));
        when(optionRepository.findByItemIdOrderByPosition(7L)).thenReturn(List.of(
                new QuizOption(item, 0, "$4$", true), new QuizOption(item, 1, "$5$", false)));
        when(hintRepository.findByItemIdOrderByPosition(7L)).thenReturn(List.of(new QuizItemHint(item, 1, "Numără")));

        Quiz copy = service.copyQuiz(1L);

        assertThat(copy).isNotSameAs(quiz);
        assertThat(copy.getTitle()).isEqualTo("Simulare EN (copie)");
        assertThat(copy.getStatus()).isEqualTo(QuizStatus.DRAFT);
        assertThat(copy.getSchoolClass()).isSameAs(ninth);
        assertThat(copy.getTimeLimitMinutes()).isEqualTo(30);
        assertThat(copy.isPracticeAllowed()).isTrue();
        ArgumentCaptor<QuizOption> options = ArgumentCaptor.forClass(QuizOption.class);
        verify(optionRepository, org.mockito.Mockito.times(2)).save(options.capture());
        assertThat(options.getAllValues()).extracting(QuizOption::getText, QuizOption::isCorrect)
                .containsExactly(org.assertj.core.groups.Tuple.tuple("$4$", true), org.assertj.core.groups.Tuple.tuple("$5$", false));
        assertThat(options.getAllValues()).allSatisfy(o -> assertThat(o.getItem().getQuiz()).isSameAs(copy));
        verify(hintRepository).save(any(QuizItemHint.class));
    }

    @Test
    void aCopyOfAVeryLongTitleStillFitsTwoHundredCharacters() {
        Quiz longOne = new Quiz("x".repeat(200), null);
        when(quizRepository.findById(2L)).thenReturn(Optional.of(longOne));
        when(quizRepository.save(any(Quiz.class))).thenAnswer(i -> i.getArgument(0));

        Quiz copy = service.copyQuiz(2L);

        assertThat(copy.getTitle()).hasSize(200).endsWith(" (copie)");
    }

    // --- chapter tags (E6 mastery map) ---

    private ro.mathlms.content.Chapter chapterOf(SchoolClass cls, long id) {
        ro.mathlms.content.Book book = new ro.mathlms.content.Book(cls, "Algebra", null);
        ro.mathlms.content.Chapter chapter = new ro.mathlms.content.Chapter(book, "Fracții", null);
        ReflectionTestUtils.setField(chapter, "id", id);
        when(chapterRepository.findById(id)).thenReturn(Optional.of(chapter));
        return chapter;
    }

    @Test
    void aQuizCanBeTaggedWithAChapterThatItsQuestionsInherit() {
        ReflectionTestUtils.setField(ninth, "id", 5L);
        ro.mathlms.content.Chapter fractii = chapterOf(ninth, 30L);
        when(schoolClassRepository.findById(5L)).thenReturn(Optional.of(ninth));
        when(quizRepository.save(any(Quiz.class))).thenAnswer(i -> i.getArgument(0));

        Quiz created = service.createQuiz(new QuizSettings("Fracții", null, 5L, null, false, 30L, null));

        assertThat(created.getChapter()).isSameAs(fractii);
    }

    @Test
    void aQuizForOneClassCannotBeTaggedWithAnotherClasssChapter() {
        ReflectionTestUtils.setField(ninth, "id", 5L);
        SchoolClass tenth = new SchoolClass("Clasa a 10-a", null);
        ReflectionTestUtils.setField(tenth, "id", 6L);
        chapterOf(tenth, 31L);
        when(schoolClassRepository.findById(5L)).thenReturn(Optional.of(ninth));

        assertThatThrownBy(() -> service.createQuiz(new QuizSettings("Fracții", null, 5L, null, false, 31L, null)))
                .isInstanceOf(InvalidQuizException.class)
                .hasMessageContaining("capitol");
        verify(quizRepository, never()).save(any());
    }

    @Test
    void aQuizForEveryoneMayUseAnyChapterAndAnUnknownChapterIsNotFound() {
        SchoolClass tenth = new SchoolClass("Clasa a 10-a", null);
        ReflectionTestUtils.setField(tenth, "id", 6L);
        chapterOf(tenth, 31L);
        when(quizRepository.save(any(Quiz.class))).thenAnswer(i -> i.getArgument(0));

        assertThat(service.createQuiz(new QuizSettings("Fracții", null, null, null, false, 31L, null)).getChapter()).isNotNull();
        when(chapterRepository.findById(404L)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> service.createQuiz(new QuizSettings("Fracții", null, null, null, false, 404L, null)))
                .isInstanceOf(QuizNotFoundException.class);
    }

    @Test
    void aQuestionCanOverrideTheQuizsChapter() {
        chapterOf(ninth, 32L);
        when(quizRepository.findById(1L)).thenReturn(Optional.of(quiz));
        when(itemRepository.save(any(QuizItem.class))).thenAnswer(i -> i.getArgument(0));

        ItemDto item = items.addItem(1L, new ItemRequest(QuizItemType.OPEN, 0, "deschis", 4, null, null, null, 32L));

        assertThat(item.chapterId()).isEqualTo(32L);
    }

    @Test
    void theChapterOfAQuestionCanChangeEvenAfterStudentsTookTheQuiz() {
        // The tag is bookkeeping for the mastery map, not part of the grade: tagging old quizzes must work.
        chapterOf(ninth, 32L);
        QuizItem taken = new QuizItem(quiz, 0, QuizItemType.OPEN, "deschis", 4, null);
        ReflectionTestUtils.setField(taken, "id", 7L);
        ReflectionTestUtils.setField(quiz, "id", 1L);
        when(itemRepository.findById(7L)).thenReturn(Optional.of(taken));
        when(quizRepository.countAttempts(1L)).thenReturn(3L);
        when(itemRepository.save(any(QuizItem.class))).thenAnswer(i -> i.getArgument(0));

        ItemDto item = items.updateItem(7L, new ItemRequest(QuizItemType.OPEN, 0, "deschis", 4, null, null, null, 32L));

        assertThat(item.chapterId()).isEqualTo(32L);
    }

    // --- T2: a quiz from the chapter's exercises ---

    private ro.mathlms.content.Exercise exercise(ro.mathlms.content.Chapter chapter, long id, String statement,
                                                String solution) {
        ro.mathlms.content.Exercise exercise = new ro.mathlms.content.Exercise(chapter, statement, solution, null);
        ReflectionTestUtils.setField(exercise, "id", id);
        return exercise;
    }

    @Test
    void theTickedExercisesBecomeOpenQuestionsOfADraftForTheChaptersClass() {
        ReflectionTestUtils.setField(ninth, "id", 5L);
        ro.mathlms.content.Chapter fractii = chapterOf(ninth, 30L);
        when(chapterRepository.findById(30L)).thenReturn(Optional.of(fractii));
        when(schoolClassRepository.findById(5L)).thenReturn(Optional.of(ninth));
        when(exerciseRepository.findByChapterIdOrderById(30L)).thenReturn(List.of(
                exercise(fractii, 1L, "$\frac{1}{2}+\frac{1}{4}$", "$\frac{3}{4}$"),
                exercise(fractii, 2L, "Simplifică $\frac{6}{8}$", null),
                exercise(fractii, 3L, "Neales", null)));
        when(quizRepository.save(any(Quiz.class))).thenAnswer(i -> i.getArgument(0));
        ArgumentCaptor<QuizItem> items = ArgumentCaptor.forClass(QuizItem.class);
        when(itemRepository.save(items.capture())).thenAnswer(i -> i.getArgument(0));

        Quiz created = service.createFromExercises(30L, "Fracții — test", List.of(2L, 1L), 3);

        assertThat(created.getStatus()).isEqualTo(QuizStatus.DRAFT);
        assertThat(created.getTitle()).isEqualTo("Fracții — test");
        assertThat(created.getSchoolClass()).isSameAs(ninth);
        assertThat(created.getChapter()).isSameAs(fractii);
        // In the chapter's order, not the order of the ticks; the unticked exercise stays out.
        assertThat(items.getAllValues()).extracting(QuizItem::getPosition, QuizItem::getStatement, QuizItem::getSolution)
                .containsExactly(
                        org.assertj.core.groups.Tuple.tuple(0, "$\frac{1}{2}+\frac{1}{4}$", "$\frac{3}{4}$"),
                        org.assertj.core.groups.Tuple.tuple(1, "Simplifică $\frac{6}{8}$", null));
        assertThat(items.getAllValues()).allSatisfy(item -> {
            assertThat(item.getType()).isEqualTo(QuizItemType.OPEN);
            assertThat(item.getPoints()).isEqualTo(3);
        });
    }

    @Test
    void anExerciseFromAnotherChapterIsRefusedAndNothingIsCreated() {
        ReflectionTestUtils.setField(ninth, "id", 5L);
        ro.mathlms.content.Chapter fractii = chapterOf(ninth, 30L);
        when(chapterRepository.findById(30L)).thenReturn(Optional.of(fractii));
        when(exerciseRepository.findByChapterIdOrderById(30L)).thenReturn(List.of(exercise(fractii, 1L, "A", null)));

        assertThatThrownBy(() -> service.createFromExercises(30L, "Test", List.of(1L, 99L), 1))
                .isInstanceOf(InvalidQuizException.class)
                .hasMessageContaining("Fracții");

        verify(quizRepository, never()).save(any(Quiz.class));
    }

    @Test
    void anUnknownChapterIsA404() {
        when(chapterRepository.findById(404L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.createFromExercises(404L, "Test", List.of(1L), 1))
                .isInstanceOf(QuizNotFoundException.class);
    }
}
