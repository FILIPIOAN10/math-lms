package ro.mathlms.assignment;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.assignment.AssignmentDtos.EarlierQuestionDto;
import ro.mathlms.assignment.AssignmentDtos.EarlierQuestionsDto;
import ro.mathlms.assignment.EarlierQuestions.Met;
import ro.mathlms.audit.AuditAction;
import ro.mathlms.audit.AuditEvent;
import ro.mathlms.audit.AuditLog;
import ro.mathlms.content.Chapter;
import ro.mathlms.content.Enrollment;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.content.RoCount;
import ro.mathlms.enchapter.EnChapter;
import ro.mathlms.enchapter.EnChapterService;
import ro.mathlms.quiz.AttemptMode;
import ro.mathlms.quiz.EnChapterLinks;
import ro.mathlms.quiz.ItemResponseRepository;
import ro.mathlms.quiz.ItemStat;
import ro.mathlms.quiz.QuestionNumbers;
import ro.mathlms.quiz.Quiz;
import ro.mathlms.quiz.QuizAdminService;
import ro.mathlms.quiz.QuizAttempt;
import ro.mathlms.quiz.QuizAttemptRepository;
import ro.mathlms.quiz.QuizItem;
import ro.mathlms.quiz.QuizItemRepository;
import ro.mathlms.quiz.QuizItemType;
import ro.mathlms.quiz.QuizOption;
import ro.mathlms.quiz.QuizOptionRepository;
import ro.mathlms.quiz.QuizRepository;
import ro.mathlms.quiz.QuizStatsDtos.ItemStatDto;
import ro.mathlms.quiz.QuizStatsService;
import ro.mathlms.teaching.TeacherScope;
import ro.mathlms.user.User;

import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * „Întrebări din capitole mai vechi”: a homework ends with two or three grile the class had weeks ago, so old chapters are
 * not forgotten. Proposed from the tests at least half of the class handed in ({@link EarlierQuestions} says which and in
 * what order), chosen by the teacher, copied under their own heading when the homework is given. A search and a copy: no
 * model is called.
 */
@Service
public class EarlierQuestionsService {

    /** The heading of the copies, with what the student reads under it. */
    static final String SECTION = "Recapitulare\nÎntrebări din capitole mai vechi, ca să nu le uiți.";
    /** More than a homework takes, so the teacher can swap the ones they do not like. */
    private static final int PROPOSED = 12;

    private final EnrollmentRepository enrollmentRepository;
    private final AssignmentRepository assignmentRepository;
    private final QuizRepository quizRepository;
    private final QuizItemRepository itemRepository;
    private final QuizOptionRepository optionRepository;
    private final QuizAttemptRepository attemptRepository;
    private final ItemResponseRepository responseRepository;
    private final QuizAdminService quizAdminService;
    private final QuizStatsService statsService;
    private final EnChapterLinks chapterLinks;
    private final EnChapterService chapterService;
    private final TeacherScope scope;
    private final AuditLog auditLog;
    private final Clock clock;

    public EarlierQuestionsService(EnrollmentRepository enrollmentRepository, AssignmentRepository assignmentRepository,
                                   QuizRepository quizRepository, QuizItemRepository itemRepository,
                                   QuizOptionRepository optionRepository, QuizAttemptRepository attemptRepository,
                                   ItemResponseRepository responseRepository, QuizAdminService quizAdminService,
                                   QuizStatsService statsService, EnChapterLinks chapterLinks,
                                   EnChapterService chapterService, TeacherScope scope, AuditLog auditLog, Clock clock) {
        this.enrollmentRepository = enrollmentRepository;
        this.assignmentRepository = assignmentRepository;
        this.quizRepository = quizRepository;
        this.itemRepository = itemRepository;
        this.optionRepository = optionRepository;
        this.attemptRepository = attemptRepository;
        this.responseRepository = responseRepository;
        this.quizAdminService = quizAdminService;
        this.statsService = statsService;
        this.chapterLinks = chapterLinks;
        this.chapterService = chapterService;
        this.scope = scope;
        this.auditLog = auditLog;
        this.clock = clock;
    }

    // ---------------------------------------------------------------- what can be asked again

    /** One test the class handed in: when half of it had, and each student's last paper. */
    private record Sitting(Instant at, List<Long> papers) {
    }

    /** What a question is about: {@code key} is shared by those on the same thing, {@code name} is for the teacher. */
    private record Topic(String key, String name) {
    }

    /**
     * The questions a homework of this class can ask again, best first. {@code quizId} = the test it will be, null while it
     * is still being made; {@code enChapterIds} and {@code chapterId} (the class's own, or null) = what that one is about.
     */
    @Transactional(readOnly = true)
    public EarlierQuestionsDto propose(Long schoolClassId, Long quizId, List<Long> enChapterIds, Long chapterId) {
        Quiz quiz = quizId == null ? null : quizAdminService.getQuiz(quizId);
        boolean timed = quiz != null && quiz.getTimeLimitMinutes() != null;
        List<QuizItem> own = quiz == null ? List.of() : itemRepository.findByQuizIdOrderByPosition(quizId);
        Map<Long, Sitting> sittings = quiz == null || takesMore(quizId, own) ? sittings(schoolClassId) : Map.of();
        if (sittings.isEmpty()) {
            return new EarlierQuestionsDto(timed, List.of());
        }
        Instant now = Instant.now(clock);
        Set<Long> atWork = new HashSet<>(assignmentRepository.findQuizIdsDueAfter(schoolClassId,
                now.minus(EarlierQuestions.GAP)));
        if (quizId != null) {
            atWork.add(quizId);
        }
        Set<Long> tests = new HashSet<>(sittings.keySet());
        tests.addAll(atWork);
        List<QuizItem> items = itemRepository.findByQuizIdIn(tests);
        Map<Long, Long> chapterOfPage = chapterService.chapterOfEachPage();
        Map<Long, Topic> topics = topics(items, chapterOfPage);

        Set<String> current = items.stream().filter(i -> atWork.contains(i.getQuiz().getId()))
                .map(i -> topics.get(i.getId()).key()).collect(Collectors.toSet());
        enChapterIds.forEach(id -> current.add(enKey(chapterOfPage.getOrDefault(id, id))));
        if (chapterId != null) {
            current.add(classKey(chapterId));
        }
        Map<Long, Long> knew = responseRepository.findItemStatsByAttemptIds(sittings.values().stream()
                        .flatMap(s -> s.papers().stream()).toList()).stream()
                .collect(Collectors.toMap(ItemStat::itemId, ItemStat::correct));
        Set<Long> readable = scope.restricted() ? scope.myQuizIds() : sittings.keySet();

        List<Met> met = new ArrayList<>();
        Map<Long, QuizItem> byId = new HashMap<>();
        for (QuizItem item : items) {
            Sitting sitting = sittings.get(item.getQuiz().getId());
            if (sitting != null) {
                byId.put(item.getId(), item);
                met.add(new Met(item.getId(), words(item), topics.get(item.getId()).key(), sitting.at(),
                        knew.getOrDefault(item.getId(), 0L).intValue(), sitting.papers().size(),
                        canBeAsked(item) && readable.contains(item.getQuiz().getId())));
            }
        }
        Map<Long, Set<Long>> suspects = new HashMap<>(); // by test: the grile whose marked answer looks wrong
        List<EarlierQuestionDto> questions = EarlierQuestions
                .choose(met, current, own.stream().map(EarlierQuestionsService::words).collect(Collectors.toSet()), now)
                .stream()
                .filter(m -> m.knew() > 0 || hasItsAnswer(byId.get(m.itemId())))
                .filter(m -> !suspects.computeIfAbsent(byId.get(m.itemId()).getQuiz().getId(), this::suspects)
                        .contains(m.itemId()))
                .limit(PROPOSED)
                .map(m -> {
                    QuizItem item = byId.get(m.itemId());
                    return new EarlierQuestionDto(m.itemId(), item.getStatement(), item.getImageKey(),
                            topics.get(m.itemId()).name(), m.at(), m.knew(), m.students());
                })
                .toList();
        return new EarlierQuestionsDto(timed, questions);
    }

    /**
     * No class has it as homework (that one would get the questions too), nobody has opened it, it is no EN paper (its
     * parts and points are fixed) and it has no such questions yet.
     */
    private boolean takesMore(Long quizId, List<QuizItem> own) {
        return !own.isEmpty() && !assignmentRepository.existsByQuizId(quizId) && quizRepository.countAttempts(quizId) == 0
                && own.stream().map(QuizItem::getSection)
                .noneMatch(section -> SECTION.equals(section) || QuestionNumbers.isEnSubject(section));
    }

    /** The tests at least half of the class's students handed in, by test. */
    private Map<Long, Sitting> sittings(Long schoolClassId) {
        List<Long> students = enrollmentRepository.findBySchoolClassIdFetchStudent(schoolClassId).stream()
                .map(Enrollment::getStudent).filter(s -> !s.isErased()).map(User::getId).toList();
        if (students.isEmpty()) {
            return Map.of();
        }
        Map<Long, Map<Long, QuizAttempt>> papers = new HashMap<>(); // test → student → their last paper
        for (QuizAttempt attempt : attemptRepository.findByStudentIdsFetchQuiz(students)) {
            if (attempt.getMode() == AttemptMode.TEST && attempt.getSubmittedAt() != null) {
                papers.computeIfAbsent(attempt.getQuiz().getId(), id -> new HashMap<>())
                        .merge(attempt.getStudent().getId(), attempt,
                                (a, b) -> a.getSubmittedAt().isAfter(b.getSubmittedAt()) ? a : b);
            }
        }
        int half = (students.size() + 1) / 2;
        Map<Long, Sitting> sittings = new HashMap<>();
        papers.forEach((quizId, last) -> {
            if (last.size() >= half) {
                sittings.put(quizId, new Sitting(
                        last.values().stream().map(QuizAttempt::getSubmittedAt).sorted().toList().get(half - 1),
                        last.values().stream().map(QuizAttempt::getId).toList()));
            }
        });
        return sittings;
    }

    /** Each question's topic: its EN chapter, else the class chapter it counts for, else the test it is from. */
    private Map<Long, Topic> topics(List<QuizItem> items, Map<Long, Long> chapterOfPage) {
        EnChapterLinks.Snapshot links = chapterLinks.snapshot();
        Map<Long, Topic> topics = new HashMap<>();
        items.stream().collect(Collectors.groupingBy(i -> i.getQuiz().getId())).values().forEach(ofTest -> {
            List<QuizItem> ordered = ofTest.stream()
                    .sorted(Comparator.comparingInt(QuizItem::getPosition).thenComparing(QuizItem::getId)).toList();
            EnChapterLinks.Resolved resolved = links.resolve(ordered);
            for (QuizItem item : ordered) {
                EnChapter en = resolved.itemChapter(item);
                Chapter chapter = classChapter(item);
                topics.put(item.getId(), en != null
                        ? new Topic(enKey(chapterOfPage.getOrDefault(en.getId(), en.getId())),
                                en.getCode() + " · " + en.getTitle())
                        : chapter != null ? new Topic(classKey(chapter.getId()), chapter.getTitle())
                        : new Topic("test-" + item.getQuiz().getId(), item.getQuiz().getTitle()));
            }
        });
        return topics;
    }

    private static String enKey(Long chapterId) {
        return "en-" + chapterId;
    }

    private static String classKey(Long chapterId) {
        return "chapter-" + chapterId;
    }

    /** The chapter of the class's book a question counts for: its own, else its test's; null = none. */
    private static Chapter classChapter(QuizItem item) {
        return item.getChapter() != null ? item.getChapter() : item.getQuiz().getChapter();
    }

    /** Marked by the app, worth points, and with the picture it speaks of. */
    private static boolean canBeAsked(QuizItem item) {
        return item.getType() != QuizItemType.OPEN && item.getPoints() > 0 && !item.isImageRequired()
                && (item.getType() != QuizItemType.NUMERIC || item.getNumericAnswer() != null);
    }

    private boolean hasItsAnswer(QuizItem item) {
        return item.getType() == QuizItemType.NUMERIC
                || optionRepository.findByItemIdOrderByPosition(item.getId()).stream().anyMatch(QuizOption::isCorrect);
    }

    private Set<Long> suspects(Long quizId) {
        return statsService.getStats(quizId).items().stream().filter(i -> i.suspect() != null)
                .map(ItemStatDto::itemId).collect(Collectors.toSet());
    }

    /** What makes two questions the same: the words, not the spacing. */
    private static String words(QuizItem item) {
        return item.getStatement().strip().replaceAll("\\s+", " ");
    }

    // ---------------------------------------------------------------- asking them again

    /**
     * Copies these questions at the end of the test, under {@link #SECTION}: worth what its own grile usually are, still
     * about their old chapters, and each marked as the older question asked again. Refused once a student has opened the
     * test. Runs in the caller's transaction, so a refused homework adds nothing.
     */
    @Transactional
    public void addTo(Long quizId, List<Long> itemIds) {
        if (itemIds.isEmpty()) {
            return;
        }
        List<QuizItem> own = itemRepository.findByQuizIdOrderByPosition(quizId);
        int points = EarlierQuestions.usualPoints(own.stream().filter(i -> i.getType() != QuizItemType.OPEN)
                .map(QuizItem::getPoints).toList());
        int position = own.isEmpty() ? 0 : own.getLast().getPosition() + 1;
        EnChapterLinks.Snapshot links = chapterLinks.snapshot();
        Set<Long> chosen = new LinkedHashSet<>(itemIds);
        for (Long itemId : chosen) {
            QuizItem older = quizAdminService.getItem(itemId);
            if (older.getType() == QuizItemType.OPEN) {
                throw new InvalidAssignmentException("La final se pot adăuga doar grile și întrebări cu răspuns un număr.");
            }
            QuizItem copy = quizAdminService.copyItemInto(itemId, quizId, position);
            copy.update(position++, copy.getStatement(), points, copy.getSolution());
            copy.placeInSection(SECTION);
            copy.pointToEnChapter(links.resolve(itemRepository.findByQuizIdOrderByPosition(older.getQuiz().getId()))
                    .itemChapter(older)); // read from its place in the old test, which the copy leaves behind
            copy.tagChapter(classChapter(older));
            copy.repeat(older);
            itemRepository.save(copy);
        }
        auditLog.record(AuditEvent.of(AuditAction.QUESTION_ADDED, quizId, quizAdminService.getQuiz(quizId).getTitle())
                .details(RoCount.of(chosen.size(), "întrebare", "întrebări") + " din capitole mai vechi, câte " + points
                        + " p, la sfârșit"));
    }
}
