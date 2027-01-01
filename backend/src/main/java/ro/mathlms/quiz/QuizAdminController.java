package ro.mathlms.quiz;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import ro.mathlms.common.DomainException;
import ro.mathlms.quiz.QuizDtos.ItemDto;
import ro.mathlms.quiz.QuizDtos.QuizDetailDto;
import ro.mathlms.quiz.QuizDtos.QuizSummaryDto;
import ro.mathlms.teaching.TeacherScope;

import java.util.ArrayList;
import java.util.List;
import java.util.function.Consumer;

/** Admin quiz-builder API. All routes are under {@code /api/admin/...} (ADMIN). */
@RestController
@PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
public class QuizAdminController {

    private final QuizAdminService service;
    private final QuizItemService itemService;
    private final TeacherScope scope;
    private final AnswerKeyChecks answerKeyChecks;
    private final WhyWrongService whyWrong;

    public QuizAdminController(QuizAdminService service, QuizItemService itemService, TeacherScope scope, AnswerKeyChecks answerKeyChecks,
                               WhyWrongService whyWrong) {
        this.service = service;
        this.itemService = itemService;
        this.scope = scope;
        this.answerKeyChecks = answerKeyChecks;
        this.whyWrong = whyWrong;
    }

    /** Every test for an ADMIN; a TEACHER's own only, filtered by the database rather than after loading them all. */
    @GetMapping("/api/admin/quizzes")
    public List<QuizSummaryDto> list() {
        // a TEACHER: the tests they wrote and those of the classes they teach (7.5 co-teachers)
        List<Quiz> quizzes = scope.restricted() ? service.listQuizzesIn(scope.myQuizIds()) : service.listQuizzes();
        return quizzes.stream().map(QuizSummaryDto::from).toList();
    }

    /**
     * Questions, papers, mean grade, deadline and answers to check per quiz, for the list's rows and Acasă (a TEACHER
     * gets their own tests). The answer check reads statistics, so it runs only on the tests the caller may see.
     */
    @GetMapping("/api/admin/quizzes/summary")
    public List<QuizListSummaryDto> summaries() {
        return answerKeyChecks.withToCheck(scope.restricted() ? service.listSummaries(scope.myQuizIds())
                : service.listSummaries());
    }

    @GetMapping("/api/admin/quizzes/{id}")
    public QuizDetailDto detail(@PathVariable Long id) {
        scope.requireQuiz(id);
        return service.getQuizDetail(id);
    }

    /** The shuffle switches of one test: questions (within each section) and the options of each grilă. */
    public record ShuffleDto(boolean items, boolean options) {
    }

    @GetMapping("/api/admin/quizzes/{id}/shuffle")
    public ShuffleDto shuffle(@PathVariable Long id) {
        scope.requireQuiz(id);
        Quiz quiz = service.getQuiz(id);
        return new ShuffleDto(quiz.isShuffleItems(), quiz.isShuffleOptions());
    }

    /** Decides the attempts started from now on; one already open keeps its order. */
    @PutMapping("/api/admin/quizzes/{id}/shuffle")
    public ShuffleDto setShuffle(@PathVariable Long id, @RequestBody ShuffleDto request) {
        scope.requireQuiz(id);
        Quiz quiz = service.setShuffle(id, request.items(), request.options());
        return new ShuffleDto(quiz.isShuffleItems(), quiz.isShuffleOptions());
    }

    /** 3.4: count how often a student leaves the running test (shown at grading; never changes a grade). */
    public record FocusTrackingDto(boolean enabled) {
    }

    @GetMapping("/api/admin/quizzes/{id}/focus-tracking")
    public FocusTrackingDto focusTracking(@PathVariable Long id) {
        scope.requireQuiz(id);
        return new FocusTrackingDto(service.getQuiz(id).isTrackFocusLoss());
    }

    @PutMapping("/api/admin/quizzes/{id}/focus-tracking")
    public FocusTrackingDto setFocusTracking(@PathVariable Long id, @RequestBody FocusTrackingDto request) {
        scope.requireQuiz(id);
        return new FocusTrackingDto(service.setFocusTracking(id, request.enabled()).isTrackFocusLoss());
    }

    /** „Corectează-ți greșelile" (V142): the switch of one test; it does nothing while the test is open for practice. */
    public record CorrectionsSwitchDto(boolean enabled, boolean practiceAllowed) {
        static CorrectionsSwitchDto of(Quiz quiz) {
            return new CorrectionsSwitchDto(quiz.isCorrections(), quiz.isPracticeAllowed());
        }
    }

    public record CorrectionsSwitchRequest(boolean enabled) {
    }

    @GetMapping("/api/admin/quizzes/{id}/corrections")
    public CorrectionsSwitchDto corrections(@PathVariable Long id) {
        scope.requireQuiz(id);
        return CorrectionsSwitchDto.of(service.getQuiz(id));
    }

    @PutMapping("/api/admin/quizzes/{id}/corrections")
    public CorrectionsSwitchDto setCorrections(@PathVariable Long id, @RequestBody CorrectionsSwitchRequest request) {
        scope.requireQuiz(id);
        return CorrectionsSwitchDto.of(service.setCorrections(id, request.enabled()));
    }

    @PostMapping("/api/admin/quizzes")
    public ResponseEntity<QuizSummaryDto> create(@Valid @RequestBody QuizRequest request) {
        Quiz created = service.createQuiz(request.settings());
        return ResponseEntity.status(HttpStatus.CREATED).body(QuizSummaryDto.from(created));
    }

    @PutMapping("/api/admin/quizzes/{id}")
    public QuizSummaryDto update(@PathVariable Long id, @Valid @RequestBody QuizRequest request) {
        scope.requireQuiz(id);
        return QuizSummaryDto.from(service.updateQuiz(id, request.settings()));
    }

    // --- 4.1 templates ---

    /** A template in the "Test nou" dialog: the teacher's own (id) or a built-in one (key). */
    public record TemplateDto(Long id, String key, String title, String description, long questions,
                              Integer timeLimitMinutes, boolean builtIn) {
    }

    public record FromTemplateRequest(@jakarta.validation.constraints.Size(max = 200) String title, Long schoolClassId) {
    }

    @GetMapping("/api/admin/quizzes/templates")
    public List<TemplateDto> templates() {
        List<TemplateDto> list = new ArrayList<>();
        for (QuizAdminService.BuiltInTemplate preset : QuizAdminService.BuiltInTemplate.values()) {
            list.add(new TemplateDto(null, preset.name(), preset.title, preset.description, 0, preset.timeLimitMinutes, true));
        }
        List<Quiz> templates = service.listTemplates(scope.currentUserId(), !scope.restricted());
        java.util.Map<Long, Long> counts = service.countItems(templates.stream().map(Quiz::getId).toList());
        for (Quiz template : templates) {
            list.add(new TemplateDto(template.getId(), null, template.getTitle(), template.getDescription(),
                    counts.getOrDefault(template.getId(), 0L), template.getTimeLimitMinutes(), false));
        }
        return list;
    }

    /** "Salvează ca șablon" on a test: the test stays as it is. */
    @PostMapping("/api/admin/quizzes/{id}/template")
    public ResponseEntity<QuizSummaryDto> saveAsTemplate(@PathVariable Long id) {
        scope.requireQuiz(id);
        return ResponseEntity.status(HttpStatus.CREATED).body(QuizSummaryDto.from(service.saveAsTemplate(id)));
    }

    /** At most this many at once: each is a copy of a whole test, pictures too, so the page asks in turns. */
    static final int MAX_TEMPLATES = 20;

    public record SaveTemplatesRequest(@NotEmpty @Size(max = MAX_TEMPLATES) List<@NotNull Long> ids) {
    }

    /** {@code saved}: the ids of the new templates, so the page can take them back. */
    public record SavedTemplatesDto(List<Long> saved, List<RefusedQuizDto> refused) {
    }

    /** The ticked tests kept as templates: an EN simulation may use their questions, no student sees them as tests. */
    @PostMapping("/api/admin/quizzes/templates")
    public SavedTemplatesDto saveSeveralAsTemplates(@Valid @RequestBody SaveTemplatesRequest request) {
        List<Long> saved = new ArrayList<>();
        List<RefusedQuizDto> refused = eachOnItsOwn(request.ids(), id -> saved.add(service.saveAsTemplateOnce(id).getId()));
        return new SavedTemplatesDto(saved, refused);
    }

    /** Runs {@code action} on each test, apart from the others; the answer has the refused ones, with the reason. */
    private List<RefusedQuizDto> eachOnItsOwn(List<Long> ids, Consumer<Long> action) {
        List<Long> distinct = ids.stream().distinct().toList();
        distinct.forEach(scope::requireQuiz); // all of them before the first change
        List<RefusedQuizDto> refused = new ArrayList<>();
        for (Quiz quiz : distinct.stream().map(service::getQuiz).toList()) {
            try {
                action.accept(quiz.getId());
            } catch (DomainException e) {
                refused.add(new RefusedQuizDto(quiz.getId(), quiz.getTitle(), e.getMessage()));
            }
        }
        return refused;
    }

    @PostMapping("/api/admin/quizzes/from-template/{id}")
    public ResponseEntity<QuizSummaryDto> fromTemplate(@PathVariable Long id,
                                                       @Valid @RequestBody(required = false) FromTemplateRequest request) {
        scope.requireQuiz(id);
        return ResponseEntity.status(HttpStatus.CREATED).body(QuizSummaryDto.from(
                service.createFromTemplate(id, request == null ? null : request.title())));
    }

    @PostMapping("/api/admin/quizzes/from-preset/{key}")
    public ResponseEntity<QuizSummaryDto> fromPreset(@PathVariable String key,
                                                     @Valid @RequestBody(required = false) FromTemplateRequest request) {
        QuizAdminService.BuiltInTemplate preset;
        try {
            preset = QuizAdminService.BuiltInTemplate.valueOf(key);
        } catch (IllegalArgumentException e) {
            throw new QuizNotFoundException("QuizTemplate", null);
        }
        return ResponseEntity.status(HttpStatus.CREATED).body(QuizSummaryDto.from(service.createFromBuiltIn(preset,
                request == null ? null : request.title(), request == null ? null : request.schoolClassId())));
    }

    @DeleteMapping("/api/admin/quizzes/templates/{id}")
    public ResponseEntity<Void> deleteTemplate(@PathVariable Long id) {
        scope.requireQuiz(id);
        service.deleteTemplate(id);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/api/admin/quizzes/{id}/copy")
    public ResponseEntity<QuizSummaryDto> copy(@PathVariable Long id) {
        scope.requireQuiz(id);
        return ResponseEntity.status(HttpStatus.CREATED).body(QuizSummaryDto.from(service.copyQuiz(id)));
    }

    /** T2: a draft quiz from the chapter's exercises the teacher ticked; the editor opens on it next. */
    @PostMapping("/api/admin/chapters/{chapterId}/quiz")
    public ResponseEntity<QuizSummaryDto> createFromChapter(@PathVariable Long chapterId,
                                                            @Valid @RequestBody ChapterQuizRequest request) {
        scope.requireChapter(chapterId);
        Quiz created = service.createFromExercises(chapterId, request.title(), request.exerciseIds(), request.points());
        return ResponseEntity.status(HttpStatus.CREATED).body(QuizSummaryDto.from(created));
    }

    @PostMapping("/api/admin/quizzes/{id}/publish")
    public QuizSummaryDto publish(@PathVariable Long id) {
        scope.requireQuiz(id);
        return QuizSummaryDto.from(service.setPublished(id, true));
    }

    /** The last two: see {@link QuizAdminService#publishOneOfSeveral}. */
    public record PublishSeveralRequest(@NotEmpty @Size(max = 200) List<@NotNull Long> ids,
                                        @Min(1) @Max(Quiz.MAX_ATTEMPTS) Integer attemptsIfUnlimited, Long classIfNone) {
    }

    /** A test left as it was, and why. */
    public record RefusedQuizDto(Long id, String title, String reason) {
    }

    public record PublishSeveralDto(int published, List<RefusedQuizDto> notPublished) {
    }

    /** The ticked drafts, each on its own: one that cannot be published does not hold back the others. */
    @PostMapping("/api/admin/quizzes/publish")
    public PublishSeveralDto publishSeveral(@Valid @RequestBody PublishSeveralRequest request) {
        if (request.classIfNone() != null) {
            scope.requireClass(request.classIfNone());
        }
        List<RefusedQuizDto> refused = eachOnItsOwn(request.ids(),
                id -> service.publishOneOfSeveral(id, request.attemptsIfUnlimited(), request.classIfNone()));
        return new PublishSeveralDto((int) request.ids().stream().distinct().count() - refused.size(), refused);
    }

    /** Who is writing the test now and the classes it is homework for: asked just before unpublishing it. */
    @GetMapping("/api/admin/quizzes/{id}/activity")
    public QuizDtos.QuizActivityDto activity(@PathVariable Long id) {
        scope.requireQuiz(id);
        return service.getActivity(id);
    }

    @PostMapping("/api/admin/quizzes/{id}/unpublish")
    public QuizSummaryDto unpublish(@PathVariable Long id) {
        scope.requireQuiz(id);
        return QuizSummaryDto.from(service.setPublished(id, false));
    }

    /** On a refused delete of a test with handed-in attempts: how many would go with {@code withResults=true}. */
    public static final String HANDED_IN_HEADER = "X-Handed-In-Attempts";

    /** On a refused delete of a published test students are writing: how many attempts are open right now. */
    public static final String IN_PROGRESS_HEADER = "X-Attempts-In-Progress";

    @DeleteMapping("/api/admin/quizzes/{id}")
    public ResponseEntity<Void> delete(@PathVariable Long id,
                                       @RequestParam(defaultValue = "false") boolean withResults) {
        scope.requireQuiz(id);
        service.deleteQuiz(id, withResults);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/api/admin/quizzes/{quizId}/items")
    public ResponseEntity<ItemDto> addItem(@PathVariable Long quizId, @Valid @RequestBody ItemRequest request) {
        scope.requireQuiz(quizId);
        return ResponseEntity.status(HttpStatus.CREATED).body(itemService.addItem(quizId, request));
    }

    @PutMapping("/api/admin/quiz-items/{itemId}")
    public ItemDto updateItem(@PathVariable Long itemId, @Valid @RequestBody ItemRequest request) {
        scope.requireQuizItem(itemId);
        return itemService.updateItem(itemId, request);
    }

    /** Applies the EN chapters the teacher kept (stage 3: proposals from "Sugerează capitolele (AI)"). */
    @PutMapping("/api/admin/quizzes/{id}/en-chapters")
    public ResponseEntity<Void> assignEnChapters(@PathVariable Long id, @Valid @RequestBody EnChapterAssignments request) {
        scope.requireQuiz(id);
        itemService.assignEnChapters(id, request.items());
        return ResponseEntity.noContent().build();
    }

    /** One place up or down, inside the question's section. */
    @PostMapping("/api/admin/quiz-items/{itemId}/move")
    public ResponseEntity<Void> moveItem(@PathVariable Long itemId, @RequestParam boolean up) {
        scope.requireQuizItem(itemId);
        service.moveItem(itemId, up);
        return ResponseEntity.noContent().build();
    }

    /** A copy of the question, right under it. */
    @PostMapping("/api/admin/quiz-items/{itemId}/copy")
    public ResponseEntity<Void> duplicateItem(@PathVariable Long itemId) {
        scope.requireQuizItem(itemId);
        service.duplicateItem(itemId);
        return ResponseEntity.noContent().build();
    }

    /** What a wrong option gives away, in the teacher's words; allowed on a test already taken. */
    @PutMapping("/api/admin/quiz-options/{optionId}/mistake")
    public ResponseEntity<Void> explainMistake(@PathVariable Long optionId, @Valid @RequestBody MistakeRequest request) {
        scope.requireQuizItem(itemService.itemIdOfOption(optionId));
        whyWrong.explain(optionId, request.mistake(), request.lessonId(), request.lessonPage());
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/api/admin/quiz-items/{itemId}")
    public ResponseEntity<Void> deleteItem(@PathVariable Long itemId) {
        scope.requireQuizItem(itemId);
        itemService.deleteItem(itemId);
        return ResponseEntity.noContent().build();
    }

    /** "Anulează" right after deleting a question: 409 once the 10 minutes are over or students started the test. */
    @PostMapping("/api/admin/quiz-items/{itemId}/restore")
    public ResponseEntity<Void> restoreItem(@PathVariable Long itemId) {
        scope.requireQuiz(itemService.quizIdOfDeletedItem(itemId));
        itemService.restoreItem(itemId);
        return ResponseEntity.noContent().build();
    }
}
