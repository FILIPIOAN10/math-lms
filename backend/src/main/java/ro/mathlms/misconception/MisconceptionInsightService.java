package ro.mathlms.misconception;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import ro.mathlms.assignment.Assignment;
import ro.mathlms.assignment.AssignmentService;
import ro.mathlms.audit.AuditAction;
import ro.mathlms.audit.AuditEvent;
import ro.mathlms.audit.AuditLog;
import ro.mathlms.content.Enrollment;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.content.RoCount;
import ro.mathlms.misconception.MisconceptionDtos.CatchUpDto;
import ro.mathlms.misconception.MisconceptionDtos.CatchUpRequest;
import ro.mathlms.misconception.MisconceptionDtos.ChapterRef;
import ro.mathlms.misconception.MisconceptionDtos.ClassMisconceptionDto;
import ro.mathlms.misconception.MisconceptionDtos.ClassMisconceptionsDto;
import ro.mathlms.misconception.MisconceptionDtos.ClassStudentHitDto;
import ro.mathlms.misconception.MisconceptionDtos.StudentMisconceptionDto;
import ro.mathlms.quiz.AnswerKeys;
import ro.mathlms.quiz.Confidence;
import ro.mathlms.quiz.Quiz;
import ro.mathlms.quiz.QuizAdminService;
import ro.mathlms.quiz.QuizSettings;
import ro.mathlms.quiz.QuizAttemptRepository;
import ro.mathlms.quiz.QuizRepository;
import ro.mathlms.teaching.TeacherScope;
import ro.mathlms.user.User;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * What the tags of the catalogue tell (V118): the typical mistakes one student made (for them, their parent and their
 * teacher), the map of one class, and a catch-up homework aimed at one mistake. A mistake counts from handed-in test
 * papers only, never a practice (it shows the right option at once); it is "fixed" once a question with the same trap
 * was answered right, in a test, after the last time it was made. The student and the parent never see a mistake from
 * a test whose answer key is still hidden from the student (a retake left): it would tell which option was wrong.
 * Nothing here calls a model.
 */
@Service
@Transactional(readOnly = true)
public class MisconceptionInsightService {

    private final MisconceptionRepository repository;
    private final MisconceptionService catalogue;
    private final EnrollmentRepository enrollmentRepository;
    private final QuizAttemptRepository attemptRepository;
    private final QuizAdminService quizAdminService;
    private final AssignmentService assignmentService;
    private final AuditLog auditLog;
    private final TeacherScope scope;
    private final AnswerKeys answerKeys;

    public MisconceptionInsightService(MisconceptionRepository repository, MisconceptionService catalogue,
                                       EnrollmentRepository enrollmentRepository,
                                       QuizAttemptRepository attemptRepository, QuizRepository quizRepository,
                                       QuizAdminService quizAdminService, AssignmentService assignmentService,
                                       AuditLog auditLog, TeacherScope scope) {
        this.repository = repository;
        this.catalogue = catalogue;
        this.enrollmentRepository = enrollmentRepository;
        this.attemptRepository = attemptRepository;
        this.quizAdminService = quizAdminService;
        this.assignmentService = assignmentService;
        this.auditLog = auditLog;
        this.scope = scope;
        this.answerKeys = new AnswerKeys(quizRepository);
    }

    // --- one student ---

    /** For the student and their parent: without the tests whose key the student may not see yet. */
    public List<StudentMisconceptionDto> forStudent(Long studentId) {
        Set<Long> hidden = answerKeys.hiddenQuizzes(attemptRepository.findByStudentIdOrderByStartedAtDesc(studentId))
                .getOrDefault(studentId, Set.of());
        return ofStudent(studentId, hidden);
    }

    /** For the teacher: every handed-in paper. */
    public List<StudentMisconceptionDto> forTeacher(Long studentId) {
        return ofStudent(studentId, Set.of());
    }

    private List<StudentMisconceptionDto> ofStudent(Long studentId, Set<Long> hiddenQuizzes) {
        List<MisconceptionHit> hits = new ArrayList<>(repository.findWrongHits(List.of(studentId)));
        hits.addAll(repository.findRightHits(List.of(studentId)));
        hits.removeIf(h -> hiddenQuizzes.contains(h.quizId()));
        Map<Long, List<MisconceptionHit>> byMistake = hits.stream()
                .collect(Collectors.groupingBy(MisconceptionHit::misconceptionId));
        Map<Long, Misconception> entries = entries(byMistake.keySet());
        List<StudentMisconceptionDto> result = new ArrayList<>();
        byMistake.forEach((id, ofMistake) -> {
            Tally tally = Tally.of(ofMistake);
            Misconception m = entries.get(id);
            if (tally.times() > 0 && m != null) {
                result.add(new StudentMisconceptionDto(id, m.getName(), m.getExplanation(),
                        ChapterRef.of(m.getEnChapter()), tally.times(), tally.tests(), tally.sure(), tally.lastAt(),
                        tally.rightSince()));
            }
        });
        result.sort(Comparator.comparing(StudentMisconceptionDto::rightSince)
                .thenComparing(Comparator.comparingInt(StudentMisconceptionDto::times).reversed())
                .thenComparing(StudentMisconceptionDto::lastAt, Comparator.reverseOrder()));
        return result;
    }

    // --- one class ---

    /**
     * The typical mistakes of the class's students (those enrolled now), the most students still making it first,
     * each with who made it and how many tagged questions the teacher has for a catch-up homework.
     */
    public ClassMisconceptionsDto forClass(Long classId) {
        Map<Long, User> students = enrollmentRepository.findBySchoolClassIdFetchStudent(classId).stream()
                .map(Enrollment::getStudent)
                .filter(s -> !s.isErased())
                .collect(Collectors.toMap(User::getId, Function.identity(), (a, b) -> a, LinkedHashMap::new));
        if (students.isEmpty()) {
            return new ClassMisconceptionsDto(0, List.of());
        }
        List<MisconceptionHit> hits = new ArrayList<>(repository.findWrongHits(students.keySet()));
        Set<Long> made = hits.stream().map(MisconceptionHit::misconceptionId).collect(Collectors.toSet());
        if (made.isEmpty()) {
            return new ClassMisconceptionsDto(students.size(), List.of());
        }
        hits.addAll(repository.findRightHits(students.keySet()).stream()
                .filter(h -> made.contains(h.misconceptionId())).toList());
        Map<Long, Misconception> entries = entries(made);
        Map<Long, Integer> questions = new HashMap<>();
        questionsFor(made).forEach((id, items) -> questions.put(id, items.size()));

        List<ClassMisconceptionDto> result = new ArrayList<>();
        hits.stream().collect(Collectors.groupingBy(MisconceptionHit::misconceptionId)).forEach((id, ofMistake) -> {
            Misconception m = entries.get(id);
            if (m == null) {
                return;
            }
            List<ClassStudentHitDto> who = new ArrayList<>();
            ofMistake.stream().collect(Collectors.groupingBy(MisconceptionHit::studentId)).forEach((studentId, own) -> {
                Tally tally = Tally.of(own);
                if (tally.times() > 0) {
                    who.add(new ClassStudentHitDto(studentId, students.get(studentId).getFullName(), tally.times(),
                            tally.sure(), tally.rightSince()));
                }
            });
            who.sort(Comparator.comparing(ClassStudentHitDto::rightSince)
                    .thenComparing(Comparator.comparingInt(ClassStudentHitDto::times).reversed())
                    .thenComparing(ClassStudentHitDto::fullName));
            result.add(new ClassMisconceptionDto(id, m.getName(), ChapterRef.of(m.getEnChapter()), who.size(),
                    who.stream().mapToInt(ClassStudentHitDto::times).sum(),
                    who.stream().mapToInt(ClassStudentHitDto::sure).sum(),
                    questions.getOrDefault(id, 0), who));
        });
        result.sort(Comparator.comparingLong((ClassMisconceptionDto c) -> c.hits().stream()
                        .filter(h -> !h.rightSince()).count()).reversed()
                .thenComparing(Comparator.comparingInt(ClassMisconceptionDto::students).reversed())
                .thenComparing(ClassMisconceptionDto::name));
        return new ClassMisconceptionsDto(students.size(), result);
    }

    // --- a catch-up homework on one mistake ---

    /**
     * {@code count} questions of the teacher's tests that have the mistake as a wrong option - those the chosen
     * students have not met yet first - copied into a new test of the class, published and given to them only. One
     * transaction: a refused homework (a student not in the class, a past deadline) leaves no test behind.
     */
    @Transactional
    public CatchUpDto catchUp(Long misconceptionId, CatchUpRequest request) {
        Misconception misconception = catalogue.find(misconceptionId);
        List<TaggedItem> pool = questionsFor(Set.of(misconceptionId)).getOrDefault(misconceptionId, List.of());
        if (pool.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Nicio întrebare din testele tale nu are o variantă "
                    + "etichetată „" + misconception.getName() + "”. Etichetează variante greșite din statisticile testelor.");
        }
        Set<String> seen = new HashSet<>(repository.findStatementsSeenBy(request.studentIds(),
                pool.stream().map(TaggedItem::statement).toList()));
        List<TaggedItem> chosen = pool.stream()
                .sorted(Comparator.comparing((TaggedItem t) -> seen.contains(t.statement()))
                        .thenComparing(TaggedItem::itemId, Comparator.reverseOrder())) // newer questions first
                .limit(request.count())
                .toList();
        String title = request.title() == null || request.title().isBlank()
                ? "Recuperare: " + misconception.getName() : request.title().strip();
        Quiz quiz = quizAdminService.createQuiz(QuizSettings.generated(
                title.length() > 200 ? title.substring(0, 200) : title,
                "Întrebări cu greșeala tipică „" + misconception.getName() + "”.", request.schoolClassId()));
        for (int i = 0; i < chosen.size(); i++) {
            quizAdminService.copyItemInto(chosen.get(i).itemId(), quiz.getId(), i);
        }
        quizAdminService.setPublished(quiz.getId(), true);
        Assignment homework = assignmentService.createForStudents(quiz.getId(), request.schoolClassId(),
                request.studentIds(), request.dueAt());
        auditLog.record(AuditEvent.of(AuditAction.QUIZ_FROM_MISCONCEPTION, quiz.getId(), quiz.getTitle())
                .details(RoCount.of(chosen.size(), "întrebare", "întrebări") + " cu greșeala tipică „"
                        + misconception.getName() + "”, pentru " + RoCount.of(homework.getStudentIds().size(), "elev", "elevi")));
        return new CatchUpDto(quiz.getId(), homework.getId(), chosen.size());
    }

    /**
     * The questions with each mistake that the signed-in teacher may copy (their tests; every test for an admin), one
     * per statement (a test and its copies count once).
     */
    private Map<Long, List<TaggedItem>> questionsFor(Collection<Long> misconceptionIds) {
        Set<Long> visible = scope.restricted() ? scope.myQuizIds() : null;
        Map<Long, Map<String, TaggedItem>> byMistake = new HashMap<>();
        for (TaggedItem item : repository.findTaggedItems(misconceptionIds)) {
            if (visible == null || visible.contains(item.quizId())) {
                byMistake.computeIfAbsent(item.misconceptionId(), k -> new LinkedHashMap<>())
                        .merge(MisconceptionService.key(item.statement()), item,
                                (a, b) -> a.itemId() > b.itemId() ? a : b); // the newest copy
            }
        }
        Map<Long, List<TaggedItem>> result = new HashMap<>();
        byMistake.forEach((id, items) -> result.put(id, List.copyOf(items.values())));
        return result;
    }

    private Map<Long, Misconception> entries(Collection<Long> ids) {
        return repository.findAllWithChapter().stream()
                .filter(m -> ids.contains(m.getId()))
                .collect(Collectors.toMap(Misconception::getId, Function.identity()));
    }

    /** One mistake's answers of one student (or many): how often wrong, in how many tests, how sure, and since. */
    record Tally(int times, int tests, int sure, Instant lastAt, boolean rightSince) {

        static Tally of(List<MisconceptionHit> hits) {
            List<MisconceptionHit> wrong = hits.stream().filter(MisconceptionHit::wrong).toList();
            if (wrong.isEmpty()) {
                return new Tally(0, 0, 0, null, false);
            }
            Instant last = wrong.stream().map(MisconceptionHit::at).max(Comparator.naturalOrder()).orElseThrow();
            Map<Long, Instant> lastPerStudent = new HashMap<>();
            for (MisconceptionHit hit : wrong) {
                lastPerStudent.merge(hit.studentId(), hit.at(), (a, b) -> a.isAfter(b) ? a : b);
            }
            boolean rightSince = lastPerStudent.entrySet().stream().allMatch(e -> hits.stream()
                    .anyMatch(h -> !h.wrong() && h.studentId().equals(e.getKey()) && h.at().isAfter(e.getValue())));
            return new Tally(wrong.size(), (int) wrong.stream().map(MisconceptionHit::quizId).distinct().count(),
                    (int) wrong.stream().filter(h -> h.confidence() == Confidence.SURE).count(), last, rightSince);
        }
    }
}
