package ro.mathlms.followup;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.assignment.Assignment;
import ro.mathlms.assignment.AssignmentService;
import ro.mathlms.audit.AuditAction;
import ro.mathlms.audit.AuditEvent;
import ro.mathlms.audit.AuditLog;
import ro.mathlms.audit.AuditText;
import ro.mathlms.notification.NotificationService;
import ro.mathlms.notification.NotificationType;
import ro.mathlms.content.Enrollment;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.content.RoCount;
import ro.mathlms.content.SchoolClass;
import ro.mathlms.enchapter.EnChapter;
import ro.mathlms.followup.FollowUpDtos.CandidateDto;
import ro.mathlms.followup.FollowUpDtos.ChapterDto;
import ro.mathlms.followup.FollowUpDtos.CreateRequest;
import ro.mathlms.followup.FollowUpDtos.CreatedDto;
import ro.mathlms.followup.FollowUpDtos.LostQuestionDto;
import ro.mathlms.followup.FollowUpDtos.PickRequest;
import ro.mathlms.followup.FollowUpDtos.ProposalDto;
import ro.mathlms.followup.FollowUpRanking.Option;
import ro.mathlms.followup.FollowUpRanking.Origin;
import ro.mathlms.quiz.EnChapterLinks;
import ro.mathlms.quiz.InvalidQuizException;
import ro.mathlms.quiz.ItemResponse;
import ro.mathlms.quiz.ItemResponseRepository;
import ro.mathlms.quiz.QuestionNumbers;
import ro.mathlms.quiz.Quiz;
import ro.mathlms.quiz.QuizAdminService;
import ro.mathlms.quiz.QuizSettings;
import ro.mathlms.quiz.QuizAttempt;
import ro.mathlms.quiz.QuizAttemptRepository;
import ro.mathlms.quiz.QuizAttemptStatus;
import ro.mathlms.quiz.QuizInUseException;
import ro.mathlms.quiz.QuizItem;
import ro.mathlms.quiz.QuizItemPart;
import ro.mathlms.quiz.QuizItemPartRepository;
import ro.mathlms.quiz.QuizItemRepository;
import ro.mathlms.quiz.QuizItemType;
import ro.mathlms.quiz.QuizNotFoundException;
import ro.mathlms.quiz.QuizOption;
import ro.mathlms.quiz.QuizOptionRepository;
import ro.mathlms.quiz.QuizRepository;
import ro.mathlms.recap.RecapExercise;
import ro.mathlms.recap.RecapExerciseRepository;
import ro.mathlms.recap.RecapPart;
import ro.mathlms.recap.RecapReview;
import ro.mathlms.recap.RecapService;
import ro.mathlms.teaching.TeacherScope;

import java.sql.Array;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * „Test asemănător”: from a graded paper, for each question the student lost points on, similar questions they have not
 * seen - from the teacher's other tests and from the collection's approved exercises, on the same EN chapter, the
 * nearest by meaning first when the questions are indexed ({@code similar_index}, V71) - and then a published test of the
 * ones the teacher picks, given as homework to that student only (V59), each question remembering the one it stands in
 * for (V85). Search and copy only: no model is called, so nothing is made up and nothing costs tokens.
 *
 * <p>A teacher only ever draws from their own tests (an ADMIN from all); a question the student has seen or will see - in
 * any test they started or were given as homework, or a copy of one with the same statement - is never offered, nor a
 * grilă without its right answer.
 */
@Service
public class FollowUpTestService {

    /** Replacements offered for one lost question. */
    static final int CANDIDATES = 5;
    /** Questions near by meaning considered for one lost question, before the chapter and kind order them. */
    private static final int NEAREST = 20;
    static final String TITLE_SUFFIX = " — test asemănător";

    private final QuizAttemptRepository attemptRepository;
    private final QuizRepository quizRepository;
    private final QuizItemRepository itemRepository;
    private final QuizOptionRepository optionRepository;
    private final QuizItemPartRepository partRepository;
    private final ItemResponseRepository responseRepository;
    private final RecapExerciseRepository recapRepository;
    private final EnrollmentRepository enrollmentRepository;
    private final EnChapterLinks enChapterLinks;
    private final QuizAdminService quizAdminService;
    private final RecapService recapService;
    private final AssignmentService assignmentService;
    private final TeacherScope scope;
    private final AuditLog auditLog;
    private final NotificationService notifications;
    private final JdbcTemplate jdbc;
    private final double minDistance;
    private final double maxDistance;

    public FollowUpTestService(QuizAttemptRepository attemptRepository, QuizRepository quizRepository,
                               QuizItemRepository itemRepository, QuizOptionRepository optionRepository,
                               QuizItemPartRepository partRepository, ItemResponseRepository responseRepository,
                               RecapExerciseRepository recapRepository, EnrollmentRepository enrollmentRepository,
                               EnChapterLinks enChapterLinks, QuizAdminService quizAdminService,
                               RecapService recapService, AssignmentService assignmentService, TeacherScope scope,
                               AuditLog auditLog, NotificationService notifications, JdbcTemplate jdbc,
                               @Value("${app.similar.min-distance:0.02}") double minDistance,
                               @Value("${app.similar.max-distance:0.5}") double maxDistance) {
        this.attemptRepository = attemptRepository;
        this.quizRepository = quizRepository;
        this.itemRepository = itemRepository;
        this.optionRepository = optionRepository;
        this.partRepository = partRepository;
        this.responseRepository = responseRepository;
        this.recapRepository = recapRepository;
        this.enrollmentRepository = enrollmentRepository;
        this.enChapterLinks = enChapterLinks;
        this.quizAdminService = quizAdminService;
        this.recapService = recapService;
        this.assignmentService = assignmentService;
        this.scope = scope;
        this.auditLog = auditLog;
        this.notifications = notifications;
        this.jdbc = jdbc;
        this.minDistance = minDistance;
        this.maxDistance = maxDistance;
    }

    // --- what is worked out once per paper ---

    /** A question of the teacher's other tests that may stand in for a lost one, with its EN chapters and contents. */
    private record BankItem(QuizItem item, Set<Long> chapters, EnChapter itemChapter, List<QuizItemPart> parts,
                            List<EnChapter> partChapters, List<String> options) {
    }

    /** A lost question: its number, points, the EN chapters it was lost on, its replacements best first. */
    private record Lost(QuizItem item, String number, int awarded, List<EnChapter> chapters, List<Option> options) {
    }

    private record Plan(QuizAttempt attempt, List<Lost> lost, List<Integer> suggested, Map<Long, BankItem> bank,
                        Map<Long, RecapExercise> exercises) {
    }

    private Plan plan(Long attemptId) {
        QuizAttempt attempt = attemptRepository.findById(attemptId)
                .orElseThrow(() -> new QuizNotFoundException("QuizAttempt", attemptId));
        if (attempt.getStatus() != QuizAttemptStatus.GRADED) {
            throw new QuizInUseException("Lucrarea nu are încă nota finală: finalizeaz-o, apoi fă testul asemănător.");
        }
        EnChapterLinks.Snapshot links = enChapterLinks.snapshot();
        List<QuizItem> paper = itemRepository.findByQuizIdOrderByPosition(attempt.getQuiz().getId());
        EnChapterLinks.Resolved paperLinks = links.resolve(paper);
        Map<Long, String> numbers = QuestionNumbers.of(paper);
        Map<Long, List<QuizItemPart>> paperParts = partsOf(paper);
        Map<Long, ItemResponse> responses = responseRepository.findByAttemptId(attemptId).stream()
                .collect(Collectors.toMap(r -> r.getItem().getId(), Function.identity()));

        // What the student has or will have in front of them: tests they started, and tests given to them as homework
        // (a test of similar questions made earlier included) - its questions would come twice.
        Long studentId = attempt.getStudent().getId();
        Set<Long> seenQuizzes = attemptRepository.findByStudentIdOrderByStartedAtDesc(studentId)
                .stream().map(a -> a.getQuiz().getId()).collect(Collectors.toSet());
        quizRepository.findHomeworkGivenTo(List.of(studentId)).forEach(given -> seenQuizzes.add(given.quizId()));
        seenQuizzes.add(attempt.getQuiz().getId());
        Set<String> seenStatements = itemRepository.findByQuizIdIn(seenQuizzes).stream()
                .map(i -> normalized(i.getStatement())).collect(Collectors.toSet());
        Map<Long, BankItem> bank = bank(seenQuizzes, seenStatements, links);
        Map<Long, RecapExercise> exercises = new HashMap<>();
        Map<Long, List<RecapExercise>> recapByChapter = new HashMap<>();

        List<Lost> lost = new ArrayList<>();
        for (QuizItem item : paper) {
            ItemResponse response = responses.get(item.getId());
            int awarded = response == null || response.getAwardedPoints() == null ? 0 : response.getAwardedPoints();
            if (item.getPoints() == 0 || awarded >= item.getPoints()) {
                continue;
            }
            List<EnChapter> chapters = lostChapters(item, paperParts.getOrDefault(item.getId(), List.of()), response,
                    paperLinks);
            Set<Long> chapterIds = chapters.stream().map(EnChapter::getId).collect(Collectors.toSet());
            boolean open = item.getType() == QuizItemType.OPEN;
            Map<Long, Double> near = nearest(item.getId(), bank.keySet());
            List<Option> options = new ArrayList<>();
            for (BankItem candidate : bank.values()) {
                boolean sameChapter = candidate.chapters().stream().anyMatch(chapterIds::contains);
                Double distance = near.get(candidate.item().getId());
                if (sameChapter || distance != null) {
                    options.add(new Option(Origin.QUESTION, candidate.item().getId(), sameChapter,
                            (candidate.item().getType() == QuizItemType.OPEN) == open, distance, true));
                }
            }
            for (Long chapterId : chapterIds) {
                for (RecapExercise exercise : recapByChapter.computeIfAbsent(chapterId, this::approvedOn)) {
                    if (!seenStatements.contains(normalized(exercise.getStatement()))
                            && exercise.getQuizIds().stream().noneMatch(seenQuizzes::contains)) {
                        exercises.put(exercise.getId(), exercise);
                        options.add(new Option(Origin.RECAP, exercise.getId(), true, open, null,
                                !exercise.getQuizIds().isEmpty()));
                    }
                }
            }
            lost.add(new Lost(item, numbers.get(item.getId()), awarded, chapters,
                    distinctStatements(options, bank, exercises)));
        }
        List<Integer> suggested = FollowUpRanking.suggest(lost.stream().map(Lost::options).toList());
        return new Plan(attempt, lost, suggested, bank, exercises);
    }

    /**
     * The EN chapters a question was lost on: for a problem with requirements, those of the requirements that lost
     * points (b) right and a) wrong means a) is what to practise); otherwise, or when they have none, the question's.
     */
    private static List<EnChapter> lostChapters(QuizItem item, List<QuizItemPart> parts, ItemResponse response,
                                                EnChapterLinks.Resolved links) {
        Set<EnChapter> chapters = new LinkedHashSet<>();
        Map<Long, Integer> given = response == null ? Map.of() : response.getPartPoints();
        for (QuizItemPart part : parts) {
            Integer points = given.get(part.getId());
            if (points == null || points < part.getPoints()) {
                EnChapter chapter = links.partChapter(part);
                if (chapter != null) {
                    chapters.add(chapter);
                }
            }
        }
        if (chapters.isEmpty() && links.itemChapter(item) != null) {
            chapters.add(links.itemChapter(item));
        }
        return List.copyOf(chapters);
    }

    /**
     * The questions the teacher may draw from: their tests (an ADMIN's: all) other than the ones the student started,
     * without copies of a question the student saw, and only those a student can answer (a grilă with its right
     * option, a number question with its number).
     */
    private Map<Long, BankItem> bank(Set<Long> seenQuizzes, Set<String> seenStatements, EnChapterLinks.Snapshot links) {
        List<Long> ownIds = scope.restricted() ? quizRepository.findIdsByTeacherId(scope.currentUserId())
                : quizRepository.findAllIds();
        Set<Long> quizIds = ownIds.stream().filter(id -> !seenQuizzes.contains(id))
                .collect(Collectors.toSet());
        if (quizIds.isEmpty()) {
            return Map.of();
        }
        List<QuizItem> items = itemRepository.findByQuizIdIn(quizIds);
        Map<Long, List<QuizItemPart>> parts = partsOf(items);
        Map<Long, List<QuizOption>> options = items.isEmpty() ? Map.of()
                : optionRepository.findByItemIdInOrderByItemIdAscPositionAsc(items.stream().map(QuizItem::getId).toList())
                        .stream().collect(Collectors.groupingBy(o -> o.getItem().getId()));
        Map<Long, BankItem> bank = new java.util.LinkedHashMap<>();
        Map<Long, List<QuizItem>> byQuiz = items.stream().collect(Collectors.groupingBy(i -> i.getQuiz().getId()));
        for (List<QuizItem> quizItems : byQuiz.values()) {
            List<QuizItem> ordered = quizItems.stream().sorted(Comparator.comparingInt(QuizItem::getPosition)
                    .thenComparing(QuizItem::getId)).toList();
            EnChapterLinks.Resolved resolved = links.resolve(ordered);
            for (QuizItem item : ordered) {
                List<QuizOption> own = options.getOrDefault(item.getId(), List.of());
                boolean answerable = switch (item.getType()) {
                    case SINGLE_CHOICE -> own.stream().anyMatch(QuizOption::isCorrect);
                    case NUMERIC -> item.getNumericAnswer() != null;
                    default -> true;
                };
                if (!answerable || seenStatements.contains(normalized(item.getStatement()))) {
                    continue;
                }
                List<QuizItemPart> ownParts = parts.getOrDefault(item.getId(), List.of());
                EnChapter itemChapter = resolved.itemChapter(item);
                List<EnChapter> partChapters = new ArrayList<>();
                Set<Long> chapters = new HashSet<>();
                if (itemChapter != null) {
                    chapters.add(itemChapter.getId());
                }
                for (QuizItemPart part : ownParts) {
                    EnChapter chapter = resolved.partChapter(part);
                    partChapters.add(chapter);
                    if (chapter != null) {
                        chapters.add(chapter.getId());
                    }
                }
                bank.put(item.getId(), new BankItem(item, chapters, itemChapter, ownParts, partChapters,
                        own.stream().map(QuizOption::getText).toList()));
            }
        }
        return bank;
    }

    private List<RecapExercise> approvedOn(Long chapterId) {
        return recapRepository.findByEnChapterIdAndReviewOrderByTemaAscNumberAscIdAsc(chapterId, RecapReview.APPROVED)
                .stream().filter(e -> !e.isFigureMissing()).toList();
    }

    /** Best first, at most {@link #CANDIDATES}, never two with the same statement (a test and its copy). */
    private static List<Option> distinctStatements(List<Option> options, Map<Long, BankItem> bank,
                                                   Map<Long, RecapExercise> exercises) {
        Set<String> statements = new HashSet<>();
        List<Option> kept = new ArrayList<>();
        for (Option option : FollowUpRanking.rank(options, Integer.MAX_VALUE)) {
            String statement = option.origin() == Origin.QUESTION ? bank.get(option.id()).item().getStatement()
                    : exercises.get(option.id()).getStatement();
            if (kept.size() < CANDIDATES && statements.add(normalized(statement))) {
                kept.add(option);
            }
        }
        return kept;
    }

    /**
     * The questions of {@code pool} near the lost one by meaning, with their distance: same embedding model only, a copy
     * (closer than {@code app.similar.min-distance}) and anything farther than {@code app.similar.max-distance} left
     * out. Empty when the lost question is not indexed (the nightly job has not reached it, or the tutor is off).
     */
    private Map<Long, Double> nearest(Long sourceItemId, Set<Long> pool) {
        if (pool.isEmpty()) {
            return Map.of();
        }
        Map<Long, Double> near = new HashMap<>();
        jdbc.query(connection -> {
            var statement = connection.prepareStatement("""
                    WITH src AS (SELECT embedding, embedded_with FROM similar_index WHERE item_id = ?)
                    SELECT s.item_id, s.embedding <=> src.embedding AS distance
                    FROM similar_index s, src
                    WHERE s.embedded_with = src.embedded_with AND s.item_id = ANY(?)
                      AND s.embedding <=> src.embedding >= ? AND s.embedding <=> src.embedding <= ?
                    ORDER BY distance LIMIT ?""");
            Array ids = connection.createArrayOf("bigint", pool.toArray());
            statement.setLong(1, sourceItemId);
            statement.setArray(2, ids);
            statement.setDouble(3, minDistance);
            statement.setDouble(4, maxDistance);
            statement.setInt(5, NEAREST);
            return statement;
        }, rs -> {
            near.put(rs.getLong("item_id"), rs.getDouble("distance"));
        });
        return near;
    }

    private Map<Long, List<QuizItemPart>> partsOf(List<QuizItem> items) {
        return items.isEmpty() ? Map.of()
                : partRepository.findByItemIdInOrderByItemIdAscPositionAsc(items.stream().map(QuizItem::getId).toList())
                        .stream().collect(Collectors.groupingBy(p -> p.getItem().getId()));
    }

    /** Spaces do not make another question: "Calculează  $1+1$. " is "Calculează $1+1$.". */
    private static String normalized(String statement) {
        return statement == null ? "" : statement.strip().replaceAll("\\s+", " ");
    }

    // --- the proposal ---

    @Transactional(readOnly = true)
    public ProposalDto propose(Long attemptId) {
        Plan plan = plan(attemptId);
        List<LostQuestionDto> questions = new ArrayList<>();
        for (int i = 0; i < plan.lost().size(); i++) {
            Lost lost = plan.lost().get(i);
            QuizItem item = lost.item();
            EnChapter shown = lost.chapters().isEmpty() ? null : lost.chapters().getFirst();
            questions.add(new LostQuestionDto(item.getId(), lost.number(), item.getType(), item.getStatement(),
                    item.getPoints(), lost.awarded(),
                    shown == null ? null : new ChapterDto(shown.getId(), shown.getCode(), shown.getTitle()),
                    lost.options().stream().map(o -> candidate(o, plan)).toList(), plan.suggested().get(i)));
        }
        String title = plan.attempt().getQuiz().getTitle();
        return new ProposalDto(attemptId, title, plan.attempt().getStudent().getFullName(), suggestedTitle(title),
                questions);
    }

    /** "Testul 1 — test asemănător", the old title cut so the whole still fits the 200 characters a title may have. */
    static String suggestedTitle(String title) {
        int room = 200 - TITLE_SUFFIX.length();
        return (title.length() > room ? title.substring(0, room) : title) + TITLE_SUFFIX;
    }

    private static CandidateDto candidate(Option option, Plan plan) {
        if (option.origin() == Origin.QUESTION) {
            BankItem bankItem = plan.bank().get(option.id());
            QuizItem item = bankItem.item();
            return new CandidateDto(Origin.QUESTION.name(), item.getId(), item.getType(), item.getStatement(),
                    item.getPoints(), item.getQuiz().getTitle(), item.getImageKey(), bankItem.options(),
                    bankItem.parts().stream().map(QuizItemPart::getStatement).toList());
        }
        RecapExercise exercise = plan.exercises().get(option.id());
        return new CandidateDto(Origin.RECAP.name(), exercise.getId(), QuizItemType.OPEN, exercise.getStatement(),
                RecapService.pointsOf(exercise), exercise.getSourceKey(), exercise.getImageKey(), List.of(),
                exercise.getParts().stream().map(RecapPart::getStatement).toList());
    }

    // --- the new test ---

    /**
     * The picked replacements, in the paper's order, as a published test for the paper's student, given to them only
     * with this deadline. One transaction: a refused homework (a past deadline) leaves no test behind. Every pick must
     * be one the proposal offers now for a question lost on this paper, each question and each replacement at most once.
     */
    @Transactional
    public CreatedDto create(Long attemptId, CreateRequest request) {
        Plan plan = plan(attemptId);
        Map<Long, Integer> order = new HashMap<>();
        for (int i = 0; i < plan.lost().size(); i++) {
            order.put(plan.lost().get(i).item().getId(), i);
        }
        Set<Long> answered = new HashSet<>();
        Set<String> taken = new HashSet<>();
        Map<Integer, Option> chosen = new java.util.TreeMap<>();
        for (PickRequest pick : request.picks()) {
            Integer index = order.get(pick.itemId());
            if (index == null) {
                throw new InvalidQuizException("Alege înlocuitori doar pentru întrebările la care elevul a pierdut puncte.");
            }
            Lost lost = plan.lost().get(index);
            if (!answered.add(pick.itemId())) {
                throw new InvalidQuizException("Întrebarea " + lost.number() + " are deja un înlocuitor ales.");
            }
            Option option = lost.options().stream()
                    .filter(o -> o.origin().name().equals(pick.kind()) && o.id() == pick.id())
                    .findFirst()
                    .orElseThrow(() -> new InvalidQuizException("Înlocuitorul ales pentru întrebarea " + lost.number()
                            + " nu (mai) este printre cele propuse. Redeschide fereastra și alege din listă."));
            if (!taken.add(option.key())) {
                throw new InvalidQuizException("Aceeași întrebare e aleasă de două ori: fiecare întrebare a testului "
                        + "trebuie să fie alta.");
            }
            chosen.put(index, option);
        }

        QuizAttempt attempt = plan.attempt();
        Long classId = classFor(attempt);
        String source = attempt.getQuiz().getTitle();
        List<String> numbers = chosen.keySet().stream().map(i -> plan.lost().get(i).number()).toList();
        Quiz quiz = quizAdminService.createQuiz(QuizSettings.generated(request.title().strip(),
                "Asemănător cu „" + source + "”: " + (numbers.size() == 1 ? "întrebarea " : "întrebările ")
                        + String.join(", ", numbers) + ".",
                classId));
        quiz.followUpOf(attempt.getId());
        quizRepository.save(quiz);
        int position = 0;
        int fromTests = 0;
        for (Map.Entry<Integer, Option> entry : chosen.entrySet()) {
            Option option = entry.getValue();
            QuizItem item;
            if (option.origin() == Origin.QUESTION) {
                item = quizAdminService.copyItemInto(option.id(), quiz.getId(), position);
                pinChapters(item, plan.bank().get(option.id()));
                fromTests++;
            } else {
                item = recapService.addToQuiz(quiz.getId(), option.id(), position);
            }
            item.standInFor(plan.lost().get(entry.getKey()).item().getId());
            itemRepository.save(item);
            position++;
        }
        quizAdminService.setPublished(quiz.getId(), true);
        Assignment homework = assignmentService.createForStudents(quiz.getId(), classId,
                List.of(attempt.getStudent().getId()), request.dueAt(), null, false);
        notifications.notify(attempt.getStudent(), NotificationType.FOLLOWUP_ASSIGNED,
                "Un test făcut pentru tine", "„" + quiz.getTitle() + "”, asemănător cu „" + source
                        + "”. Termen: " + AuditText.dateTime(request.dueAt()) + ".", "/quizzes");
        int fromCollection = chosen.size() - fromTests;
        auditLog.record(AuditEvent.of(AuditAction.QUIZ_FOLLOW_UP, quiz.getId(), quiz.getTitle())
                .details("asemănător cu „" + source + "”: " + RoCount.of(chosen.size(), "întrebare", "întrebări")
                        + " (" + fromTests + " din teste, " + fromCollection + " din culegere)")
                .about(attempt.getStudent()));
        return new CreatedDto(quiz.getId(), homework.getId(), chosen.size());
    }

    /**
     * A question copied from another test leaves its heading behind ("SUBIECTUL I" would mean nothing here), so the EN
     * chapters it had there - chosen, or worked out from its place - are kept by pinning them on the copy.
     */
    private void pinChapters(QuizItem copy, BankItem source) {
        copy.placeInSection(null);
        copy.pointToEnChapter(source.itemChapter());
        List<QuizItemPart> parts = partRepository.findByItemIdOrderByPosition(copy.getId());
        for (int i = 0; i < parts.size() && i < source.partChapters().size(); i++) {
            parts.get(i).pointToEnChapter(source.partChapters().get(i));
            partRepository.save(parts.get(i));
        }
    }

    /**
     * Homework is given to a class: the paper's test's class, or - for a test for every student, or of a class that is in
     * the archive by now - the student's class (one of this teacher's, for a teacher).
     */
    private Long classFor(QuizAttempt attempt) {
        SchoolClass testClass = attempt.getQuiz().getSchoolClass();
        if (testClass != null && !testClass.isArchived()) {
            return testClass.getId();
        }
        Long teacher = scope.restricted() ? scope.currentUserId() : null;
        return enrollmentRepository.findByStudentIdFetchClass(attempt.getStudent().getId()).stream()
                .map(Enrollment::getSchoolClass)
                .filter(c -> teacher == null || Objects.equals(teacher, c.getTeacherId()))
                .map(SchoolClass::getId)
                .min(Comparator.naturalOrder())
                .orElseThrow(() -> new InvalidQuizException("Elevul nu e înscris în nicio clasă"
                        + (teacher == null ? "" : " de-a ta") + ": tema se dă unei clase."));
    }
}
