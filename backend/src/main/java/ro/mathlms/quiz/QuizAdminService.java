package ro.mathlms.quiz;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.audit.AuditAction;
import ro.mathlms.audit.AuditEvent;
import ro.mathlms.audit.AuditLog;
import ro.mathlms.audit.AuditText;
import ro.mathlms.cache.AfterCommitCacheEvictor;
import ro.mathlms.cache.CacheNames;
import ro.mathlms.content.ClassArchiveException;
import ro.mathlms.content.SchoolClass;
import ro.mathlms.content.RoCount;
import ro.mathlms.content.Chapter;
import ro.mathlms.content.ChapterRepository;
import ro.mathlms.content.Exercise;
import ro.mathlms.content.ExerciseRepository;
import ro.mathlms.content.SchoolClassRepository;
import ro.mathlms.quiz.QuizDtos.ItemDto;
import ro.mathlms.quiz.QuizDtos.QuizDetailDto;
import ro.mathlms.teaching.TeacherScope;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Admin authoring of quizzes: quiz CRUD, publish, and item/option management. Quiz-level changes are always journalled;
 * question-level ones only once students can see the quiz (published, or already taken) - drafting a test question by
 * question, or importing 30 at once, is not something anyone will need to account for later.
 */
@Service
public class QuizAdminService {

    private final QuizRepository quizRepository;
    private final QuizItemRepository itemRepository;
    private final QuizOptionRepository optionRepository;
    private final QuizItemHintRepository hintRepository;
    private final SchoolClassRepository schoolClassRepository;
    private final ChapterRepository chapterRepository;
    private final ExerciseRepository exerciseRepository;
    private final AfterCommitCacheEvictor cacheEvictor;
    private final QuestionImageService imageService;
    private final AuditLog auditLog;
    private final QuizItemPartRepository partRepository;
    private final EnChapterLinks enChapterLinks;
    private final UnfinishedAttempts unfinishedAttempts;
    private final TeacherScope scope;
    private final DeletedQuestionPurger purger;

    public QuizAdminService(QuizRepository quizRepository, QuizItemRepository itemRepository,
                            QuizOptionRepository optionRepository, QuizItemHintRepository hintRepository,
                            SchoolClassRepository schoolClassRepository, ChapterRepository chapterRepository,
                            ExerciseRepository exerciseRepository, AfterCommitCacheEvictor cacheEvictor,
                            QuestionImageService imageService, AuditLog auditLog, QuizItemPartRepository partRepository,
                            EnChapterLinks enChapterLinks, UnfinishedAttempts unfinishedAttempts,
                            TeacherScope scope, DeletedQuestionPurger purger) {
        this.purger = purger;
        this.enChapterLinks = enChapterLinks;
        this.unfinishedAttempts = unfinishedAttempts;
        this.scope = scope;
        this.partRepository = partRepository;
        this.imageService = imageService;
        this.auditLog = auditLog;
        this.chapterRepository = chapterRepository;
        this.exerciseRepository = exerciseRepository;
        this.quizRepository = quizRepository;
        this.itemRepository = itemRepository;
        this.optionRepository = optionRepository;
        this.hintRepository = hintRepository;
        this.schoolClassRepository = schoolClassRepository;
        this.cacheEvictor = cacheEvictor;
    }

    /** Items define a quiz's max score, so any change to them invalidates every stats/progress entry. */
    void dropScoreCaches() {
        cacheEvictor.evictAll(CacheNames.QUIZ_STATS);
        cacheEvictor.evictAll(CacheNames.PROGRESS);
    }

    // --- quiz-level ---

    public List<Quiz> listQuizzes() {
        return quizRepository.findByTemplateFalseAndSimulationFalseAndExitTicketFalse();
    }

    /** 7.5: the given tests (a teacher's own and their classes'), templates, simulations (6.3) and exit tickets left out. */
    public List<Quiz> listQuizzesIn(java.util.Set<Long> ids) {
        return ids.isEmpty() ? List.of()
                : quizRepository.findByIdInOrderByIdAsc(ids).stream().filter(q -> !q.isTemplate() && !q.isSimulation()
                                && !q.isExitTicket())
                        .toList();
    }

    /** Only this teacher's tests, filtered by the database (audit 2026-11-05 L2: it was findAll, then kept in memory). */
    public List<Quiz> listQuizzesOwnedBy(Long teacherId) {
        return teacherId == null ? List.of()
                : quizRepository.findByTeacherId(teacherId).stream().filter(q -> !q.isTemplate() && !q.isExitTicket())
                        .toList();
    }

    // --- 4.1 templates ---

    /** The templates every teacher starts with: only settings, the questions are theirs to add. */
    public enum BuiltInTemplate {
        EN_MOCK("Simulare EN completă", "120 de minute, o singură încercare, ieșirile din test numărate.", 120, 1, true),
        SHORT_TEST("Test de 20 de minute", "20 de minute, o singură încercare.", 20, 1, false),
        PRACTICE("Exersare liberă", "Fără timp, încercări nelimitate, se poate exersa.", null, null, false);

        public final String title;
        public final String description;
        public final Integer timeLimitMinutes;
        public final Integer maxAttempts;
        public final boolean trackFocusLoss;

        BuiltInTemplate(String title, String description, Integer timeLimitMinutes, Integer maxAttempts,
                        boolean trackFocusLoss) {
            this.title = title;
            this.description = description;
            this.timeLimitMinutes = timeLimitMinutes;
            this.maxAttempts = maxAttempts;
            this.trackFocusLoss = trackFocusLoss;
        }
    }

    public long countItems(Long quizId) {
        return itemRepository.countByQuizId(quizId);
    }

    /** The item counts of many quizzes at once, keyed by quiz id (a quiz with no items is missing). */
    public Map<Long, Long> countItems(java.util.Collection<Long> quizIds) {
        Map<Long, Long> counts = new java.util.HashMap<>();
        if (!quizIds.isEmpty()) {
            itemRepository.countItemsByQuizIds(quizIds).forEach(r -> counts.put(r.getQuizId(), r.getTotal()));
        }
        return counts;
    }

    /** The teacher's own templates (an ADMIN sees every one), newest first. */
    public List<Quiz> listTemplates(Long teacherId, boolean everyone) {
        if (everyone) {
            return quizRepository.findByTemplateTrueOrderByIdDesc();
        }
        return teacherId == null ? List.of() : quizRepository.findByTeacherIdAndTemplateTrueOrderByIdDesc(teacherId);
    }

    /** "Salvează ca șablon": a copy of the test (questions and settings) kept as a template; the test is untouched. */
    @Transactional
    public Quiz saveAsTemplate(Long id) {
        Quiz source = getQuiz(id);
        if (source.isTemplate()) {
            throw new InvalidQuizException("Acesta e deja un șablon.");
        }
        Quiz template = copyOf(source, source.getTitle(), true);
        auditLog.record(AuditEvent.of(AuditAction.QUIZ_TEMPLATE_SAVED, template.getId(), template.getTitle())
                .details("după testul „" + source.getTitle() + "”"));
        return template;
    }

    /** One of several saved at once: pressed again, it does not save a second template of the same test. */
    @Transactional
    public Quiz saveAsTemplateOnce(Long id) {
        if (itemRepository.countByQuizId(id) == 0) {
            throw new InvalidQuizException("Testul nu are nicio întrebare.");
        }
        if (quizRepository.existsByTeacherIdAndTemplateTrueAndTitle(scope.currentUserId(), getQuiz(id).getTitle())) {
            throw new InvalidQuizException("Ai deja un șablon cu titlul acesta.");
        }
        return saveAsTemplate(id);
    }

    /** "Test nou → Din șablon": a draft test with the template's questions and settings. */
    @Transactional
    public Quiz createFromTemplate(Long templateId, String title) {
        Quiz template = getQuiz(templateId);
        if (!template.isTemplate()) {
            throw new QuizNotFoundException("QuizTemplate", templateId);
        }
        Quiz created = copyOf(template, title == null || title.isBlank() ? template.getTitle() : title.strip(), false);
        auditLog.record(AuditEvent.of(AuditAction.QUIZ_CREATED, created.getId(), created.getTitle())
                .details("din șablonul „" + template.getTitle() + "”"));
        return created;
    }

    /** "Test nou → Din șablon" with a built-in one: an empty draft with its settings. */
    @Transactional
    public Quiz createFromBuiltIn(BuiltInTemplate preset, String title, Long schoolClassId) {
        Quiz quiz = createQuiz(new QuizSettings(title == null || title.isBlank() ? preset.title : title.strip(), null,
                schoolClassId, preset.timeLimitMinutes, preset.timeLimitMinutes == null, null, preset.maxAttempts));
        quiz.trackFocusLoss(preset.trackFocusLoss);
        return quizRepository.save(quiz);
    }

    /** Deletes one of the teacher's templates (nobody ever took it: templates are never published). */
    @Transactional
    public void deleteTemplate(Long id) {
        Quiz template = getQuiz(id);
        if (!template.isTemplate()) {
            throw new QuizNotFoundException("QuizTemplate", id);
        }
        deleteQuiz(id);
    }

    /**
     * How many attempts the test has, asked under a lock on its row (audit 2026-11-05 L3): what follows - replacing
     * options, moving or deleting a question - relies on "nobody took it", and a student starting it in between would
     * leave answers pointing at options that are gone. The lock makes that start wait until this change commits.
     */
    long attemptsLocked(Long quizId) {
        quizRepository.lockForEdit(quizId);
        return quizRepository.countAttempts(quizId);
    }

    /** The list rows' numbers (see {@link QuizRepository#listSummaries()}), for every quiz. */
    public List<QuizListSummaryDto> listSummaries() {
        return quizRepository.listSummaries().stream().map(QuizListSummaryDto::from).toList();
    }

    /** {@link #listSummaries()} for these tests only (a teacher's own), without computing everyone else's. */
    public List<QuizListSummaryDto> listSummaries(java.util.Set<Long> quizIds) {
        return quizIds.isEmpty() ? List.of()
                : quizRepository.listSummariesOf(quizIds).stream().map(QuizListSummaryDto::from).toList();
    }

    public Quiz getQuiz(Long id) {
        return quizRepository.findById(id)
                .orElseThrow(() -> new QuizNotFoundException("Quiz", id));
    }

    /** One query per kind (options, hints, requirements) for the whole quiz, not three per question. */
    @Transactional(readOnly = true)
    public QuizDetailDto getQuizDetail(Long id) {
        Quiz quiz = getQuiz(id);
        List<QuizItem> quizItems = itemRepository.findByQuizIdOrderByPosition(id);
        EnChapterLinks.Resolved links = linksOf(quizItems);
        List<Long> itemIds = quizItems.stream().map(QuizItem::getId).toList();
        Map<Long, List<QuizOption>> options = itemIds.isEmpty() ? Map.of()
                : optionRepository.findByItemIdInOrderByItemIdAscPositionAsc(itemIds).stream()
                        .collect(Collectors.groupingBy(o -> o.getItem().getId()));
        Map<Long, List<QuizItemHint>> hints = itemIds.isEmpty() ? Map.of()
                : hintRepository.findByItemIdInOrderByItemIdAscPositionAsc(itemIds).stream()
                        .collect(Collectors.groupingBy(h -> h.getItem().getId()));
        Map<Long, List<QuizItemPart>> parts = itemIds.isEmpty() ? Map.of()
                : partRepository.findByItemIdInOrderByItemIdAscPositionAsc(itemIds).stream()
                        .collect(Collectors.groupingBy(p -> p.getItem().getId()));
        List<ItemDto> items = quizItems.stream()
                .map(item -> ItemDto.from(item, options.getOrDefault(item.getId(), List.of()),
                        hints.getOrDefault(item.getId(), List.of()),
                        parts.getOrDefault(item.getId(), List.of()), links))
                .toList();
        return QuizDetailDto.of(quiz, items, quizRepository.countAttempts(id) > 0);
    }

    /**
     * The shuffle switches (V65). Any time, even on a test students took: it decides only the attempts started from now
     * on (each attempt keeps the order it began with), and grading never depends on the order.
     */
    @Transactional
    public Quiz setShuffle(Long id, boolean items, boolean options) {
        Quiz quiz = getQuiz(id);
        quiz.shuffle(items, options);
        return quizRepository.save(quiz);
    }

    /** 3.4: whether the test counts how often a student leaves it while it runs (EN mocks). */
    @Transactional
    public Quiz setFocusTracking(Long id, boolean on) {
        Quiz quiz = getQuiz(id);
        quiz.trackFocusLoss(on);
        return quizRepository.save(quiz);
    }

    /** V142: whether students may correct their wrong answers for half of the points, after the final grade. */
    @Transactional
    public Quiz setCorrections(Long id, boolean on) {
        Quiz quiz = getQuiz(id);
        quiz.allowCorrections(on);
        return quizRepository.save(quiz);
    }

    @Transactional
    public Quiz createQuiz(QuizSettings settings) {
        Quiz quiz = new Quiz(settings.title(), settings.description());
        SchoolClass target = findClass(settings.schoolClassId());
        quiz.assignToClass(target);
        // the chapter its questions practise must fit the test's class
        quiz.tagChapter(chapterFitting(settings.chapterId(), target, null));
        quiz.changeTimeLimit(settings.timeLimitMinutes());
        quiz.allowPractice(settings.practiceAllowed());
        quiz.limitAttempts(settings.maxAttempts());
        quiz.ownedBy(scope.currentUserId());
        Quiz saved = quizRepository.save(quiz);
        auditLog.record(AuditEvent.of(AuditAction.QUIZ_CREATED, saved.getId(), saved.getTitle())
                .details(audience(saved)));
        return saved;
    }

    /** "pentru Clasa a 9-a" / "pentru toți elevii". */
    private static String audience(Quiz quiz) {
        return quiz.getSchoolClass() == null ? "pentru toți elevii" : "pentru " + quiz.getSchoolClass().getName();
    }

    /** Students see it (published) or saw it (has attempts): from then on, its questions' edits are journalled. */
    boolean seenByStudents(Quiz quiz) {
        return quiz.getStatus() == QuizStatus.PUBLISHED || quizRepository.countAttempts(quiz.getId()) > 0;
    }

    void recordQuestion(AuditAction action, QuizItem item, String number, String details) {
        auditLog.record(AuditEvent.of(action, item.getQuiz().getId(), AuditText.question(item.getQuiz().getTitle(), number))
                .details(details));
    }

    @Transactional
    public Quiz updateQuiz(Long id, QuizSettings settings) {
        Long schoolClassId = settings.schoolClassId();
        Integer timeLimitMinutes = settings.timeLimitMinutes();
        Integer maxAttempts = settings.maxAttempts();
        Long chapterId = settings.chapterId();
        boolean practiceAllowed = settings.practiceAllowed();
        Quiz quiz = getQuiz(id);
        SchoolClass target = keptOrNewClass(quiz, schoolClassId);
        Chapter chapter = chapterFitting(chapterId, target, quiz.getChapter());
        requireNoHomeworkElsewhere(id, schoolClassId, quiz, target);
        String oldTitle = quiz.getTitle();
        AuditText.Changes changes = new AuditText.Changes()
                .addIfDifferent(quiz.getDescription(), settings.description(), "descriere")
                .addIfDifferent(classId(quiz.getSchoolClass()), schoolClassId, "elevi: " + audience(target))
                .addIfDifferent(quiz.getTimeLimitMinutes(), timeLimitMinutes,
                        "timp " + minutes(quiz.getTimeLimitMinutes()) + " → " + minutes(timeLimitMinutes))
                .addIfDifferent(quiz.getMaxAttempts(), maxAttempts,
                        "încercări " + attempts(quiz.getMaxAttempts()) + " → " + attempts(maxAttempts))
                .addIf(quiz.isPracticeAllowed() != practiceAllowed, practiceAllowed ? "exersare permisă" : "exersare oprită")
                .addIfDifferent(quiz.getChapter() == null ? null : quiz.getChapter().getId(), chapterId, "capitol");
        quiz.update(settings.title(), settings.description());
        quiz.assignToClass(target);
        quiz.changeTimeLimit(timeLimitMinutes); // attempts already running keep their own deadline
        quiz.allowPractice(practiceAllowed);    // practice already in progress simply finishes; no new one can start
        quiz.tagChapter(chapter);               // only bookkeeping for the mastery map: allowed even once taken
        quiz.limitAttempts(maxAttempts);        // decides only the next start: what was handed in stays handed in
        Quiz saved = quizRepository.save(quiz);
        String renamed = AuditText.renamedFrom(oldTitle, quiz.getTitle());
        String details = renamed == null ? changes.joined()
                : changes.isEmpty() ? renamed : renamed + "; " + changes.joined();
        auditLog.record(AuditEvent.of(AuditAction.QUIZ_UPDATED, id, quiz.getTitle()).details(details));
        return saved;
    }

    /** A test reserved for one class can no longer be opened by the other classes it is homework for. */
    private void requireNoHomeworkElsewhere(Long id, Long schoolClassId, Quiz quiz, SchoolClass target) {
        List<String> stranded = target == null ? List.of()
                : quizRepository.findAssignedClassNamesOtherThan(id, schoolClassId);
        if (!stranded.isEmpty()) {
            throw new QuizInUseException("Testul „" + quiz.getTitle() + "” e temă pentru " + String.join(", ", stranded)
                    + ": dacă îl rezervi pentru " + target.getName() + ", elevii de acolo nu-l mai pot deschide. "
                    + "Șterge întâi tema din pagina Teme sau lasă testul la „Toți elevii”.");
        }
    }

    private static String audience(SchoolClass target) {
        return target == null ? "toți elevii" : target.getName();
    }

    private static Long classId(SchoolClass schoolClass) {
        return schoolClass == null ? null : schoolClass.getId();
    }

    private static String attempts(Integer limit) {
        return limit == null ? "nelimitate" : String.valueOf(limit);
    }

    private static String minutes(Integer limit) {
        return limit == null ? "fără limită" : limit + " min";
    }

    /**
     * The chapter to tag with, or {@code null}. A quiz for one class may only use that class's chapters (a quiz for
     * every student may use any): otherwise its answers would colour a class map it does not belong to.
     *
     * <p>Whoever may edit the test may keep the chapter it already has ({@code current}). Another one must be of a class
     * they teach, or it is a missing one (404): the refusal below would tell a stranger its title and its class.
     */
    Chapter chapterFitting(Long chapterId, SchoolClass quizClass, Chapter current) {
        if (chapterId == null) {
            return null;
        }
        Chapter chapter = chapterRepository.findById(chapterId)
                .orElseThrow(() -> new QuizNotFoundException("Chapter", chapterId));
        SchoolClass chapterClass = chapter.getBook().getSchoolClass();
        boolean fits = quizClass == null
                ? current != null && chapterId.equals(current.getId())
                : chapterClass.getId().equals(quizClass.getId());
        if (fits) {
            return chapter;
        }
        scope.requireVisibleChapter(chapterId);
        if (quizClass != null) {
            throw new InvalidQuizException("Testul e pentru " + quizClass.getName() + ", dar capitolul „"
                    + chapter.getTitle() + "” e din " + chapterClass.getName() + ".");
        }
        return chapter;
    }

    /**
     * The class a test is for. A TEACHER must pick one of their own classes: a test "for every student" would reach the
     * students of every other teacher, so only an ADMIN may leave it empty.
     */
    private SchoolClass findClass(Long schoolClassId) {
        if (schoolClassId == null) {
            if (scope.restricted()) {
                throw new InvalidQuizException("Alege clasa testului: un test pentru toți elevii îl poate face doar un administrator.");
            }
            return null;
        }
        scope.requireClass(schoolClassId);
        return schoolClassRepository.findById(schoolClassId)
                .orElseThrow(() -> new QuizNotFoundException("SchoolClass", schoolClassId));
    }

    /**
     * The class an edited test keeps or moves to. The other settings of a test whose class is in the archive still
     * change; it moves out only if nobody took it, because its grades belong to that class's gradebook.
     */
    private SchoolClass keptOrNewClass(Quiz quiz, Long schoolClassId) {
        SchoolClass current = quiz.getSchoolClass();
        if (current != null && current.isArchived()) {
            if (current.getId().equals(schoolClassId)) {
                return current;
            }
            if (quizRepository.countAttempts(quiz.getId()) > 0) {
                throw ofArchivedClass(quiz, true);
            }
        }
        return findClass(schoolClassId);
    }

    /** A test of a class in the archive reaches nobody: it takes another class, or once taken it is copied. */
    private static ClassArchiveException ofArchivedClass(Quiz quiz, boolean taken) {
        return new ClassArchiveException("Testul „" + quiz.getTitle() + "” e al clasei „" + quiz.getSchoolClass().getName()
                + "”, care e în arhivă. " + (taken ? "Elevii l-au dat deja, așa că rămâne la ea: pentru altă clasă, copiază-l."
                : "Alege-i întâi altă clasă, din „Editează detaliile”."));
    }

    /** What the teacher is told before unpublishing: counted at that moment, never remembered from the list. */
    public QuizDtos.QuizActivityDto getActivity(Long id) {
        getQuiz(id);
        return new QuizDtos.QuizActivityDto(quizRepository.countStudentsWriting(id), quizRepository.countHomeworkClasses(id));
    }

    @Transactional
    public Quiz setPublished(Long id, boolean published) {
        Quiz quiz = getQuiz(id);
        QuizStatus before = quiz.getStatus();
        if (published) {
            if (quiz.isTemplate()) {
                throw new InvalidQuizException("Un șablon nu se publică: fă din el un test („Test nou → Din șablon”).");
            }
            if (quiz.getSchoolClass() != null && quiz.getSchoolClass().isArchived()) {
                throw ofArchivedClass(quiz, quizRepository.countAttempts(id) > 0);
            }
            // A copy of a colleague's test, or of a template, has no class: published, every teacher's students would see it.
            if (before != QuizStatus.PUBLISHED && quiz.getSchoolClass() == null && scope.restricted()) {
                throw new InvalidQuizException("Alege întâi clasa testului, din „Editează detaliile”: un test pentru toți "
                        + "elevii îl poate publica doar un administrator.");
            }
            if (itemRepository.countByQuizId(id) == 0) {
                throw new InvalidQuizException("Adaugă cel puțin o întrebare înainte să publici testul.");
            }
            requireEveryGrilaAnswered(quiz);
            quiz.publish();
        } else {
            quiz.unpublish();
        }
        Quiz saved = quizRepository.save(quiz);
        if (quiz.getStatus() != before) {
            auditLog.record(AuditEvent.of(published ? AuditAction.QUIZ_PUBLISHED : AuditAction.QUIZ_UNPUBLISHED,
                    id, quiz.getTitle()));
        }
        return saved;
    }

    /**
     * One of several published at once; what the test has of its own stays. {@code attemptsIfUnlimited}: the limit for a
     * test without one, since after the grade the student sees the answers and could write it again ({@link AnswerKeys}); null =
     * leave it. {@code classIfNone}: the class for a test without one; null = every student, which only an ADMIN may choose.
     */
    @Transactional
    public Quiz publishOneOfSeveral(Long id, Integer attemptsIfUnlimited, Long classIfNone) {
        Quiz quiz = getQuiz(id);
        if (quiz.getStatus() != QuizStatus.PUBLISHED) {
            AuditText.Changes changes = new AuditText.Changes();
            if (quiz.getSchoolClass() == null) {
                reserve(id, quiz, classIfNone, changes);
            }
            if (attemptsIfUnlimited != null && quiz.getMaxAttempts() == null) {
                changes.addIf(true, "încercări " + attempts(null) + " → " + attempts(attemptsIfUnlimited));
                quiz.limitAttempts(attemptsIfUnlimited);
            }
            if (!changes.isEmpty()) {
                auditLog.record(AuditEvent.of(AuditAction.QUIZ_UPDATED, id, quiz.getTitle()).details(changes.joined()));
            }
        }
        return setPublished(id, true);
    }

    /**
     * Before a draft is published as a class's homework: a TEACHER's test without a class becomes that class's, since
     * {@link #setPublished} would refuse it. An ADMIN's stays for every student.
     */
    @Transactional
    public void reserveForHomework(Long id, Long schoolClassId) {
        Quiz quiz = getQuiz(id);
        if (quiz.getStatus() != QuizStatus.PUBLISHED && quiz.getSchoolClass() == null && scope.restricted()) {
            AuditText.Changes changes = new AuditText.Changes();
            reserve(id, quiz, schoolClassId, changes);
            auditLog.record(AuditEvent.of(AuditAction.QUIZ_UPDATED, id, quiz.getTitle()).details(changes.joined()));
        }
    }

    /** Gives a test without a class the one asked for; null = every student, which {@link #findClass} leaves to an ADMIN. */
    private void reserve(Long id, Quiz quiz, Long schoolClassId, AuditText.Changes changes) {
        SchoolClass target = findClass(schoolClassId);
        requireNoHomeworkElsewhere(id, schoolClassId, quiz, target);
        Long chapterId = quiz.getChapter() == null ? null : quiz.getChapter().getId();
        chapterFitting(chapterId, target, quiz.getChapter()); // refuses a chapter of another class
        changes.addIf(target != null, "elevi: " + audience(target));
        quiz.assignToClass(target);
    }

    /** Students would be marked against nothing: a grilă without its right answer keeps the test from being published. */
    private void requireEveryGrilaAnswered(Quiz quiz) {
        List<QuizItem> items = itemRepository.findByQuizIdOrderByPosition(quiz.getId());
        Map<Long, String> numbers = QuestionNumbers.of(items);
        List<String> unanswered = items.stream()
                .filter(i -> i.getType() == QuizItemType.SINGLE_CHOICE)
                .filter(i -> optionRepository.findByItemIdOrderByPosition(i.getId()).stream().noneMatch(QuizOption::isCorrect))
                .map(i -> numbers.get(i.getId()))
                .toList();
        if (!unanswered.isEmpty()) {
            throw new InvalidQuizException((unanswered.size() == 1 ? "Grila " + unanswered.get(0) + " nu are"
                    : "Grilele " + String.join(", ", unanswered) + " nu au") + " răspunsul corect. Pune baremul "
                    + "(„Barem din poze”) sau bifează varianta corectă, apoi publică.");
        }
    }

    /**
     * A DRAFT copy with the same audience, timer, practice flag, items, options and hints: variant B of a test, or the
     * editable version of a quiz students already took (that one's items are frozen). Attempts and homework stay behind.
     */
    @Transactional
    public Quiz copyQuiz(Long id) {
        Quiz source = getQuiz(id);
        Quiz saved = copyOf(source, copyTitle(source.getTitle()), source.isTemplate());
        auditLog.record(AuditEvent.of(AuditAction.QUIZ_COPIED, saved.getId(), saved.getTitle())
                .details("copie după „" + source.getTitle() + "”"));
        return saved;
    }

    /** The test's settings and every question, as a new draft (a template when {@code template}). */
    private Quiz copyOf(Quiz source, String title, boolean template) {
        Long id = source.getId();
        Quiz copy = new Quiz(title, source.getDescription());
        Set<Long> myClasses = scope.restricted() ? scope.myClassIds() : null;
        copy.assignToClass(classOfCopy(myClasses, source.getSchoolClass()));
        copy.changeTimeLimit(source.getTimeLimitMinutes());
        copy.allowPractice(source.isPracticeAllowed());
        copy.limitAttempts(source.getMaxAttempts());
        copy.shuffle(source.isShuffleItems(), source.isShuffleOptions());
        copy.trackFocusLoss(source.isTrackFocusLoss());
        copy.allowCorrections(source.isCorrections());
        copy.tagChapter(ownChapter(myClasses, source.getChapter()));
        copy.ownedBy(scope.currentUserId()); // the copy belongs to whoever made it
        copy.markTemplate(template);
        Quiz saved = quizRepository.save(copy);
        for (QuizItem item : itemRepository.findByQuizIdOrderByPosition(id)) {
            copyItem(item, saved, item.getPosition()).tagChapter(ownChapter(myClasses, item.getChapter()));
        }
        return saved;
    }

    /**
     * The class of a copy: the same one - or none, for a colleague copying a test shared with the school (7.5). A test of
     * last year's „8A” is copied for this year's „8A”; without one the copy stays with the archived class, where nobody
     * sees it, until the teacher picks its class ({@link #setPublished} asks for it).
     */
    private SchoolClass classOfCopy(Set<Long> myClasses, SchoolClass source) {
        if (source == null || !teaches(myClasses, source)) {
            return null;
        }
        return !source.isArchived() ? source : schoolClassRepository.findByName(source.getNameBeforeArchive())
                .filter(current -> !current.isArchived() && teaches(myClasses, current))
                .orElse(source);
    }

    /** {@code myClasses}: null = every class (an ADMIN). */
    private static boolean teaches(Set<Long> myClasses, SchoolClass schoolClass) {
        return myClasses == null || myClasses.contains(schoolClass.getId());
    }

    /** A chapter lives in a class's book: a copy keeps it only when the copier teaches that class, this year. */
    private static Chapter ownChapter(Set<Long> myClasses, Chapter chapter) {
        if (chapter == null) {
            return null;
        }
        SchoolClass schoolClass = chapter.getBook().getSchoolClass();
        return !schoolClass.isArchived() && teaches(myClasses, schoolClass) ? chapter : null;
    }

    /**
     * A copy of any question, with everything it holds, as a new one at {@code position} of a test nobody took yet
     * („Test asemănător” takes questions from the teacher's other tests this way).
     */
    @Transactional
    public QuizItem copyItemInto(Long itemId, Long quizId, int position) {
        Quiz target = getQuiz(quizId);
        requireNotTaken(target, "nu mai poți adăuga întrebări");
        QuizItem source = getItem(itemId);
        requireAnsweredIfPublished(target, source);
        QuizItem copy = copyItem(source, target, position);
        dropScoreCaches();
        return copy;
    }

    /**
     * 4.2 "Adaugă în test" from the question bank: copies of the picked questions (with options, hints, parts and
     * picture), at the end of the test, in the order given. The originals stay where they are.
     */
    @Transactional
    public int importItems(Long quizId, List<Long> itemIds) {
        Quiz target = getQuiz(quizId);
        requireNotTaken(target, "nu mai poți adăuga întrebări");
        List<QuizItem> existing = itemRepository.findByQuizIdOrderByPosition(quizId);
        int position = existing.isEmpty() ? 0 : existing.get(existing.size() - 1).getPosition() + 1;
        int added = 0;
        for (Long itemId : new java.util.LinkedHashSet<>(itemIds)) {
            QuizItem source = getItem(itemId);
            requireAnsweredIfPublished(target, source);
            QuizItem copy = copyItem(source, target, position++);
            added++;
            if (seenByStudents(target)) {
                recordQuestion(AuditAction.QUESTION_ADDED, copy,
                        QuestionNumbers.of(copy, itemRepository.findByQuizIdOrderByPosition(quizId)),
                        copy.getPoints() + " p, din banca de întrebări");
            }
        }
        dropScoreCaches();
        return added;
    }

    /** A grilă without its right option cannot be copied into a published test (see {@link #saveOptionsIfSingleChoice}). */
    private void requireAnsweredIfPublished(Quiz target, QuizItem item) {
        if (target.getStatus() == QuizStatus.PUBLISHED && item.getType() == QuizItemType.SINGLE_CHOICE
                && optionRepository.findByItemIdOrderByPosition(item.getId()).stream().noneMatch(QuizOption::isCorrect)) {
            throw new InvalidQuizException("O grilă aleasă nu are răspunsul corect și testul e publicat.");
        }
    }

    /** A question with everything it holds, as a new one in {@code target}. */
    private QuizItem copyItem(QuizItem item, Quiz target, int position) {
        QuizItem fresh = new QuizItem(target, position, item.getType(),
                item.getStatement(), item.getPoints(), item.getSolution());
        fresh.tagChapter(item.getChapter());
        fresh.pointToEnChapter(item.getEnChapter());
        fresh.placeInSection(item.getSection());
        fresh.explainOnVideo(item.getVideoId());
        if (item.getType() == QuizItemType.NUMERIC) {
            fresh.expectNumber(item.getNumericAnswer());
        }
        String imageCopy = imageService.copyOf(item.getImageKey()); // each question owns its own file
        if (imageCopy != null) {
            fresh.attachImage(imageCopy);
        } else {
            fresh.requireImage(item.isImageRequired());
        }
        QuizItem itemCopy = itemRepository.save(fresh);
        for (QuizOption option : optionRepository.findByItemIdOrderByPosition(item.getId())) {
            QuizOption optionCopy = new QuizOption(itemCopy, option.getPosition(), option.getText(), option.isCorrect());
            optionCopy.explainMistake(option.getMistake());
            optionCopy.tagMisconception(option.getMisconceptionId());
            optionRepository.save(optionCopy);
        }
        for (QuizItemHint hint : hintRepository.findByItemIdOrderByPosition(item.getId())) {
            hintRepository.save(new QuizItemHint(itemCopy, hint.getPosition(), hint.getText()));
        }
        for (QuizItemPart part : partRepository.findByItemIdOrderByPosition(item.getId())) {
            QuizItemPart partCopy = new QuizItemPart(itemCopy, part.getPosition(), part.getStatement(), part.getPoints(),
                    part.getSolution());
            partCopy.pointToEnChapter(part.getEnChapter());
            partCopy.expectResult(part.getFinalAnswer());
            partRepository.save(partCopy);
        }
        return itemCopy;
    }

    /**
     * Moves a question one place up or down inside its section: past a heading it would land under another subject. Not
     * once students took the test, since the numbers on their papers would no longer match.
     */
    @Transactional
    public void moveItem(Long itemId, boolean up) {
        QuizItem item = getItem(itemId);
        Quiz quiz = item.getQuiz();
        if (attemptsLocked(quiz.getId()) > 0) {
            throw new QuizInUseException("Testul „" + quiz.getTitle() + "” a fost deja dat de elevi: ordinea întrebărilor "
                    + "nu se mai poate schimba, numerele din lucrările lor n-ar mai fi aceleași. "
                    + "Apasă „Copiază” pe rândul testului și modifică copia.");
        }
        List<QuizItem> items = new java.util.ArrayList<>(itemRepository.findByQuizIdOrderByPosition(quiz.getId()));
        int from = items.indexOf(item);
        int to = up ? from - 1 : from + 1;
        if (to < 0 || to >= items.size() || !java.util.Objects.equals(items.get(to).getSection(), item.getSection())) {
            throw new InvalidQuizException("Întrebarea e deja la capătul secțiunii ei.");
        }
        java.util.Collections.swap(items, from, to);
        renumber(items);
        dropScoreCaches();
        if (seenByStudents(quiz)) {
            recordQuestion(AuditAction.QUESTION_UPDATED, item, QuestionNumbers.of(item, items),
                    up ? "mutată mai sus" : "mutată mai jos");
        }
    }

    /** A copy of a question, right under it: a variant is usually written next to the original. */
    @Transactional
    public void duplicateItem(Long itemId) {
        QuizItem item = getItem(itemId);
        Quiz quiz = item.getQuiz();
        requireNotTaken(quiz, "nu mai poți adăuga întrebări");
        List<QuizItem> items = new java.util.ArrayList<>(itemRepository.findByQuizIdOrderByPosition(quiz.getId()));
        int at = items.indexOf(item) + 1;
        QuizItem copy = copyItem(item, quiz, at);
        items.add(at, copy);
        renumber(items);
        dropScoreCaches();
        if (seenByStudents(quiz)) {
            recordQuestion(AuditAction.QUESTION_ADDED, copy, QuestionNumbers.of(copy, items), copy.getPoints() + " p, copie");
        }
    }

    /** Positions 0, 1, 2... in this order: older tests may have gaps or two questions on the same place. */
    private static void renumber(List<QuizItem> items) {
        for (int i = 0; i < items.size(); i++) {
            items.get(i).moveTo(i);
        }
    }

    /**
     * T2: a DRAFT quiz made of exercises from the content bank, so the teacher does not type them twice. It is for the
     * chapter's class and tagged with the chapter (mastery map). Each exercise becomes an OPEN question (exercises have
     * no answer options; the student uploads a photo) worth {@code points}, with the exercise's solution as the barem,
     * in the chapter's order. The result is a copy: editing the quiz later does not touch the bank, and vice versa.
     */
    @Transactional
    public Quiz createFromExercises(Long chapterId, String title, List<Long> exerciseIds, int points) {
        Chapter chapter = chapterRepository.findById(chapterId)
                .orElseThrow(() -> new QuizNotFoundException("Chapter", chapterId));
        Set<Long> picked = new HashSet<>(exerciseIds);
        List<Exercise> exercises = exerciseRepository.findByChapterIdOrderById(chapterId).stream()
                .filter(e -> picked.contains(e.getId()))
                .toList();
        if (exercises.size() != picked.size()) {
            throw new InvalidQuizException("Alege doar exerciții din capitolul „" + chapter.getTitle() + "”.");
        }
        Quiz quiz = new Quiz(title, null);
        // Loaded (not the lazy proxy) so the summary returned after the transaction can still read its name.
        quiz.assignToClass(findClass(chapter.getBook().getSchoolClass().getId()));
        quiz.tagChapter(chapter);
        quiz.limitAttempts(Quiz.DEFAULT_ATTEMPTS);
        quiz.ownedBy(scope.currentUserId());
        Quiz saved = quizRepository.save(quiz);
        int position = 0; // 0-based, like the builder and the text import
        for (Exercise exercise : exercises) {
            itemRepository.save(new QuizItem(saved, position++, QuizItemType.OPEN,
                    exercise.getStatement(), points, exercise.getSolution()));
        }
        auditLog.record(AuditEvent.of(AuditAction.QUIZ_CREATED, saved.getId(), saved.getTitle())
                .details("din capitolul „" + chapter.getTitle() + "”, "
                        + RoCount.of(exercises.size(), "exercițiu", "exerciții")));
        return saved;
    }

    /** "Teza (copie)", cut so it still fits the 200 characters a title may have. */
    private static String copyTitle(String title) {
        String suffix = " (copie)";
        int room = 200 - suffix.length();
        return (title.length() > room ? title.substring(0, room) : title) + suffix;
    }

    @Transactional
    public void deleteQuiz(Long id) {
        deleteQuiz(id, false);
    }

    /**
     * Deletes a test and its questions. A test with handed-in attempts stays unless {@code withResults}: those are
     * grades (and the mastery maps), so the teacher has to ask for them to go explicitly, a second time („Șterge și
     * notele”). Attempts only started go with it, but not while the test is published - a student may be writing right
     * now; once it is unpublished they cannot finish them, so "Depublică, apoi Șterge" always works.
     */
    @Transactional
    public void deleteQuiz(Long id, boolean withResults) {
        deleteQuiz(id, withResults, false);
    }

    /** {@code evenWhileWritten}: the teacher was asked and agreed that the attempts open right now go with the test. */
    @Transactional
    public void deleteQuiz(Long id, boolean withResults, boolean evenWhileWritten) {
        Quiz quiz = getQuiz(id);
        boolean published = quiz.getStatus() == QuizStatus.PUBLISHED;
        long handedIn = quizRepository.countHandedInAttempts(id);
        if (handedIn > 0 && !withResults) {
            throw new QuizHasResultsException("Testul „" + quiz.getTitle() + "” nu poate fi șters: elevii au predat deja "
                    + RoCount.of(handedIn, "încercare", "încercări") + ", cu răspunsuri și note care s-ar pierde. "
                    + (published ? "Apasă „Depublică” ca să nu mai apară la elevi."
                                 : "E deja ciornă, deci elevii nu-l mai văd; rămâne doar pentru notele lor."), handedIn);
        }
        long started = quizRepository.countAttempts(id) - handedIn; // still in progress
        if (started > 0 && published && !evenWhileWritten) {
            throw new QuizBeingTakenException("Testul „" + quiz.getTitle() + "” nu poate fi șters acum: elevii îl lucrează ("
                    + RoCount.of(started, "încercare începută și nepredată", "încercări începute și nepredate") + "). "
                    + "Apasă întâi „Depublică”, apoi „Șterge” - încercările neterminate se șterg odată cu el.", started);
        }
        int discarded = unfinishedAttempts.discard(id);
        int graded = withResults && handedIn > 0 ? unfinishedAttempts.discardHandedIn(id) : 0;
        for (QuizItem item : itemRepository.findByQuizIdOrderByPosition(id)) {
            optionRepository.deleteByItemId(item.getId());
            hintRepository.deleteByItemId(item.getId());
            imageService.deleteAfterCommit(item.getImageKey());
            imageService.deleteAfterCommit(item.getFigureSourceKey());
        }
        itemRepository.deleteAll(itemRepository.findByQuizIdOrderByPosition(id));
        purger.purgeOfQuiz(id); // questions deleted a moment ago still hold the test's row
        quizRepository.delete(quiz);
        dropScoreCaches();
        AuditEvent deleted = AuditEvent.of(AuditAction.QUIZ_DELETED, id, quiz.getTitle());
        List<String> along = new ArrayList<>();
        if (graded > 0) {
            along.add(RoCount.of(graded, "încercare predată", "încercări predate") + " (cu note)");
        }
        if (discarded > 0) {
            along.add(RoCount.of(discarded, "încercare neterminată", "încercări neterminate"));
        }
        auditLog.record(along.isEmpty() ? deleted : deleted.details("cu " + String.join(" și ", along)));
    }

    /** The papers of a demo class's made-up students, wherever they have one; for real students they stay (GDPR). */
    @Transactional
    public void deletePapersOf(java.util.Collection<Long> demoStudentIds) {
        unfinishedAttempts.discardOf(demoStudentIds);
        dropScoreCaches();
    }

    // --- item-level (editing a question: QuizItemService) ---

    public QuizItem getItem(Long itemId) {
        return itemRepository.findById(itemId)
                .orElseThrow(() -> new QuizNotFoundException("QuizItem", itemId));
    }

    /**
     * Once students have attempts, the quiz's items and points are frozen: the max score is computed from the current
     * items, so adding or removing one would silently re-grade every past attempt (and answers reference the items).
     */
    void requireNotTaken(Quiz quiz, String refused) {
        long attempts = attemptsLocked(quiz.getId());
        if (attempts > 0) {
            throw new QuizInUseException("Testul „" + quiz.getTitle() + "” a fost deja dat de elevi ("
                    + RoCount.of(attempts, "încercare", "încercări") + "): " + refused
                    + ", s-ar schimba punctajul maxim și notele lor. Apasă „Copiază” pe rândul testului și modifică copia.");
        }
    }

    private EnChapterLinks.Resolved linksOf(List<QuizItem> quizItems) {
        return enChapterLinks.resolve(quizItems);
    }
}
