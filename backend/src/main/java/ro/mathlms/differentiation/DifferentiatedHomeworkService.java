package ro.mathlms.differentiation;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.assignment.Assignment;
import ro.mathlms.assignment.AssignmentService;
import ro.mathlms.assignment.InvalidAssignmentException;
import ro.mathlms.audit.AuditAction;
import ro.mathlms.audit.AuditEvent;
import ro.mathlms.audit.AuditLog;
import ro.mathlms.content.ContentNotFoundException;
import ro.mathlms.content.Enrollment;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.content.RoCount;
import ro.mathlms.content.SchoolClass;
import ro.mathlms.content.SchoolClassRepository;
import ro.mathlms.differentiation.DifferentiationDtos.CreateRequest;
import ro.mathlms.differentiation.DifferentiationDtos.CreatedDto;
import ro.mathlms.differentiation.DifferentiationDtos.HomeworkDto;
import ro.mathlms.differentiation.DifferentiationDtos.LevelDto;
import ro.mathlms.differentiation.DifferentiationDtos.LevelOverride;
import ro.mathlms.differentiation.DifferentiationDtos.LevelResultDto;
import ro.mathlms.differentiation.DifferentiationDtos.LevelsDto;
import ro.mathlms.differentiation.DifferentiationDtos.PreviewDto;
import ro.mathlms.differentiation.DifferentiationDtos.PreviewRequest;
import ro.mathlms.differentiation.DifferentiationDtos.StudentLevelDto;
import ro.mathlms.differentiation.DifferentiationDtos.StudentResultDto;
import ro.mathlms.differentiation.DifferentiationRules.Kind;
import ro.mathlms.enchapter.EnChapter;
import ro.mathlms.enchapter.EnChapterRepository;
import ro.mathlms.mastery.EnMasteryService;
import ro.mathlms.mastery.EnMasteryService.EnChapterMasteryDto;
import ro.mathlms.quiz.EnChapterLinks;
import ro.mathlms.quiz.Quiz;
import ro.mathlms.quiz.QuizAdminService;
import ro.mathlms.quiz.QuizSettings;
import ro.mathlms.quiz.QuizItem;
import ro.mathlms.quiz.QuizItemPart;
import ro.mathlms.quiz.QuizItemPartRepository;
import ro.mathlms.quiz.QuizItemRepository;
import ro.mathlms.quiz.QuizOption;
import ro.mathlms.quiz.QuizOptionRepository;
import ro.mathlms.quiz.QuizRepository;
import ro.mathlms.quiz.QuestionBankService;
import ro.mathlms.teaching.TeacherScope;
import ro.mathlms.user.User;

import java.sql.Timestamp;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.TreeMap;
import java.util.stream.Collectors;

/**
 * 7.2: a homework on some EN chapters where every student of the class gets their own test, matched to their level on
 * those chapters ({@link DifferentiationRules}), from the teacher's own questions (an ADMIN's: all) they have not seen.
 * Each test is published and given to its student alone as catch-up homework, so the homework list, deadlines,
 * reminders and grading work as for any homework; no other student sees or opens it, and nobody is told their level.
 * Search and copy only: no model is called.
 */
@Service
public class DifferentiatedHomeworkService {

    private final TeacherScope scope;
    private final SchoolClassRepository classRepository;
    private final EnrollmentRepository enrollmentRepository;
    private final EnChapterRepository chapterRepository;
    private final EnMasteryService mastery;
    private final EnChapterLinks enChapterLinks;
    private final QuizRepository quizRepository;
    private final QuizItemRepository itemRepository;
    private final QuizOptionRepository optionRepository;
    private final QuizItemPartRepository partRepository;
    private final QuizAdminService quizAdminService;
    private final AssignmentService assignmentService;
    private final AuditLog auditLog;
    private final NamedParameterJdbcTemplate jdbc;

    public DifferentiatedHomeworkService(TeacherScope scope, SchoolClassRepository classRepository,
                                         EnrollmentRepository enrollmentRepository,
                                         EnChapterRepository chapterRepository, EnMasteryService mastery,
                                         EnChapterLinks enChapterLinks, QuizRepository quizRepository,
                                         QuizItemRepository itemRepository, QuizOptionRepository optionRepository,
                                         QuizItemPartRepository partRepository, QuizAdminService quizAdminService,
                                         AssignmentService assignmentService, AuditLog auditLog,
                                         NamedParameterJdbcTemplate jdbc) {
        this.scope = scope;
        this.classRepository = classRepository;
        this.enrollmentRepository = enrollmentRepository;
        this.chapterRepository = chapterRepository;
        this.mastery = mastery;
        this.enChapterLinks = enChapterLinks;
        this.quizRepository = quizRepository;
        this.itemRepository = itemRepository;
        this.optionRepository = optionRepository;
        this.partRepository = partRepository;
        this.quizAdminService = quizAdminService;
        this.assignmentService = assignmentService;
        this.auditLog = auditLog;
        this.jdbc = jdbc;
    }

    // --- the plan: levels and the questions each student may get ---

    /** A question of the bank on the chosen chapters, with the EN chapters to keep on its copy. */
    private record BankItem(QuizItem item, Kind kind, EnChapter itemChapter, List<EnChapter> partChapters,
                            String statement) {
    }

    private record Student(User user, int level, boolean overridden, Integer percent, int questions,
                           Map<Kind, List<Long>> pool) {

        int unseen() {
            return pool.values().stream().mapToInt(List::size).sum();
        }
    }

    private record Plan(SchoolClass schoolClass, List<EnChapter> chapters, int count, List<Student> students,
                        Map<Long, BankItem> bank) {
    }

    private Plan plan(Long classId, List<Long> chapterIds, int count, List<LevelOverride> overrides) {
        scope.requireClass(classId);
        SchoolClass schoolClass = classRepository.findById(classId)
                .orElseThrow(() -> new ContentNotFoundException("SchoolClass", classId));
        List<EnChapter> chapters = chapterRepository.findAllById(chapterIds).stream()
                .sorted(Comparator.comparingInt(EnChapter::getPosition).thenComparing(EnChapter::getId)).toList();
        if (chapters.size() != new HashSet<>(chapterIds).size()) {
            throw new InvalidAssignmentException("Unul dintre capitolele alese nu există.");
        }
        Set<Long> chosen = chapters.stream().map(EnChapter::getId).collect(Collectors.toSet());
        List<User> roster = enrollmentRepository.findBySchoolClassIdFetchStudent(classId).stream()
                .map(Enrollment::getStudent).filter(s -> !s.isErased())
                .sorted(Comparator.comparing(User::getFullName, String.CASE_INSENSITIVE_ORDER)).toList();
        if (roster.isEmpty()) {
            throw new InvalidAssignmentException("Clasa nu are elevi.");
        }
        Map<Long, Integer> moved = new HashMap<>();
        Set<Long> rosterIds = roster.stream().map(User::getId).collect(Collectors.toSet());
        for (LevelOverride override : overrides == null ? List.<LevelOverride>of() : overrides) {
            if (!rosterIds.contains(override.studentId())) {
                throw new InvalidAssignmentException("Unul dintre elevii mutați nu e în clasă.");
            }
            moved.put(override.studentId(), DifferentiationRules.checked(override.level()));
        }

        Map<Long, BankItem> bank = bank(chosen);
        Map<Long, Set<String>> seen = seenStatements(rosterIds);
        Map<Long, List<EnChapterMasteryDto>> levels = mastery.forStudents(roster);
        List<Student> students = new ArrayList<>();
        for (User student : roster) {
            int earned = 0;
            int possible = 0;
            int questions = 0;
            for (EnChapterMasteryDto chapter : levels.getOrDefault(student.getId(), List.of())) {
                if (chosen.contains(chapter.chapterId())) {
                    earned += chapter.earned();
                    possible += chapter.possible();
                    questions += chapter.questions();
                }
            }
            int ruled = DifferentiationRules.level(earned, possible, questions);
            Integer level = moved.get(student.getId());
            Set<String> mine = seen.getOrDefault(student.getId(), Set.of());
            Map<Kind, List<Long>> pool = new EnumMap<>(Kind.class);
            for (Kind kind : Kind.values()) {
                pool.put(kind, new ArrayList<>());
            }
            bank.values().stream().filter(b -> !mine.contains(b.statement()))
                    .forEach(b -> pool.get(b.kind()).add(b.item().getId()));
            // classmates at the same level should not all get the same questions: a shuffle seeded by the student
            Random random = new Random(student.getId() * 7919L + count);
            pool.values().forEach(ids -> Collections.shuffle(ids, random));
            students.add(new Student(student, level == null ? ruled : level, level != null && level != ruled,
                    possible == 0 ? null : (int) Math.round(100.0 * earned / possible), questions, pool));
        }
        return new Plan(schoolClass, chapters, count, students, bank);
    }

    /**
     * The teacher's questions (an ADMIN's: all) on the chosen EN chapters - by the question's chapter or one of its
     * requirements' - that a student can answer (a grilă with its right option, a number question with its number), one
     * per statement, never a question of another student's own test.
     */
    private Map<Long, BankItem> bank(Set<Long> chosen) {
        List<Long> ownIds = scope.restricted() ? quizRepository.findIdsByTeacherId(scope.currentUserId())
                : quizRepository.findAllIds();
        Set<Long> personal = new HashSet<>(jdbc.queryForList(
                "select quiz_id from assignment_student_quizzes", new MapSqlParameterSource(), Long.class));
        Set<Long> quizIds = ownIds.stream().filter(id -> !personal.contains(id))
                .collect(Collectors.toSet());
        if (quizIds.isEmpty()) {
            return Map.of();
        }
        List<QuizItem> items = itemRepository.findByQuizIdIn(quizIds);
        if (items.isEmpty()) {
            return Map.of();
        }
        List<Long> itemIds = items.stream().map(QuizItem::getId).toList();
        Map<Long, List<QuizOption>> options = optionRepository.findByItemIdInOrderByItemIdAscPositionAsc(itemIds)
                .stream().collect(Collectors.groupingBy(o -> o.getItem().getId()));
        Map<Long, List<QuizItemPart>> parts = partRepository.findByItemIdInOrderByItemIdAscPositionAsc(itemIds)
                .stream().collect(Collectors.groupingBy(p -> p.getItem().getId()));
        Map<Long, String> difficulty = difficulties(itemIds);
        EnChapterLinks.Snapshot links = enChapterLinks.snapshot();
        Map<Long, BankItem> bank = new LinkedHashMap<>();
        Set<String> statements = new HashSet<>();
        Map<Long, List<QuizItem>> byQuiz = items.stream().collect(Collectors.groupingBy(i -> i.getQuiz().getId(),
                TreeMap::new, Collectors.toList()));
        for (List<QuizItem> quizItems : byQuiz.values()) {
            List<QuizItem> ordered = quizItems.stream().sorted(Comparator.comparingInt(QuizItem::getPosition)
                    .thenComparing(QuizItem::getId)).toList();
            EnChapterLinks.Resolved resolved = links.resolve(ordered);
            for (QuizItem item : ordered) {
                List<QuizOption> own = options.getOrDefault(item.getId(), List.of());
                boolean answerable = item.getPoints() > 0 && switch (item.getType()) {
                    case SINGLE_CHOICE -> own.stream().anyMatch(QuizOption::isCorrect);
                    case NUMERIC -> item.getNumericAnswer() != null;
                    default -> true;
                };
                EnChapter itemChapter = resolved.itemChapter(item);
                List<EnChapter> partChapters = new ArrayList<>();
                boolean onChosen = itemChapter != null && chosen.contains(itemChapter.getId());
                for (QuizItemPart part : parts.getOrDefault(item.getId(), List.of())) {
                    EnChapter chapter = resolved.partChapter(part);
                    partChapters.add(chapter);
                    onChosen |= chapter != null && chosen.contains(chapter.getId());
                }
                String statement = normalized(item.getStatement());
                if (answerable && onChosen && statements.add(statement)) {
                    bank.put(item.getId(), new BankItem(item, DifferentiationRules.kindOf(difficulty.get(item.getId())),
                            itemChapter, partChapters, statement));
                }
            }
        }
        return bank;
    }

    /** The bank's difficulty of each question, as the question bank works it out (the teacher's say first). */
    private Map<Long, String> difficulties(List<Long> itemIds) {
        Map<Long, String> result = new HashMap<>();
        jdbc.query("""
                with stats as (
                    select r.item_id,
                           count(*) filter (where r.awarded_points is not null) as answers,
                           sum(r.awarded_points) filter (where r.awarded_points is not null) as earned
                      from item_responses r
                     where r.item_id in (:ids)
                     group by r.item_id)
                select i.id,
                       coalesce(i.difficulty_override,
                                case when coalesce(s.answers, 0) < :minAnswers or i.points = 0 then 'NEW'
                                     when round(100.0 * s.earned / (s.answers * i.points)) > 75 then 'EASY'
                                     when round(100.0 * s.earned / (s.answers * i.points)) >= 40 then 'MEDIUM'
                                     else 'HARD' end) as difficulty
                  from quiz_items i
                  left join stats s on s.item_id = i.id
                 where i.id in (:ids)
                """, new MapSqlParameterSource("ids", itemIds).addValue("minAnswers", QuestionBankService.MIN_ANSWERS),
                rs -> {
                    result.put(rs.getLong("id"), rs.getString("difficulty"));
                });
        return result;
    }

    /**
     * Per student, the statements they have seen or will see: the questions of every test they started and of every
     * test given to them as homework.
     */
    private Map<Long, Set<String>> seenStatements(Set<Long> studentIds) {
        Map<Long, Set<Long>> quizzes = new HashMap<>();
        jdbc.query("select distinct student_id, quiz_id from quiz_attempts where student_id in (:ids)",
                new MapSqlParameterSource("ids", studentIds),
                rs -> {
                    quizzes.computeIfAbsent(rs.getLong("student_id"), k -> new HashSet<>()).add(rs.getLong("quiz_id"));
                });
        quizRepository.findHomeworkGivenTo(studentIds).forEach(given ->
                quizzes.computeIfAbsent(given.studentId(), k -> new HashSet<>()).add(given.quizId()));
        Set<Long> all = quizzes.values().stream().flatMap(Set::stream).collect(Collectors.toSet());
        if (all.isEmpty()) {
            return Map.of();
        }
        Map<Long, Set<String>> byQuiz = itemRepository.findByQuizIdIn(all).stream().collect(Collectors.groupingBy(
                i -> i.getQuiz().getId(), Collectors.mapping(i -> normalized(i.getStatement()), Collectors.toSet())));
        Map<Long, Set<String>> result = new HashMap<>();
        quizzes.forEach((student, ids) -> result.put(student, ids.stream()
                .flatMap(id -> byQuiz.getOrDefault(id, Set.of()).stream()).collect(Collectors.toSet())));
        return result;
    }

    private static String normalized(String statement) {
        return statement == null ? "" : statement.strip().replaceAll("\\s+", " ");
    }

    // --- the preview ---

    @Transactional(readOnly = true)
    public PreviewDto preview(Long classId, PreviewRequest request) {
        Plan plan = plan(classId, request.chapterIds(), request.count(), request.overrides());
        List<StudentLevelDto> students = plan.students().stream()
                .map(s -> new StudentLevelDto(s.user().getId(), s.user().getFullName(), s.level(), s.overridden(),
                        s.percent(), s.questions()))
                .toList();
        List<LevelDto> levels = new ArrayList<>();
        List<String> warnings = new ArrayList<>();
        if (plan.bank().isEmpty()) {
            warnings.add("Nicio întrebare a ta pe capitolele alese: adaugă întrebări cu aceste capitole în teste.");
        }
        for (int level = 1; level <= 3; level++) {
            int current = level;
            List<Student> at = plan.students().stream().filter(s -> s.level() == current).toList();
            Map<Kind, Integer> want = DifferentiationRules.composition(level, plan.count());
            Map<Kind, Integer> have = new EnumMap<>(Kind.class);
            for (Kind kind : Kind.values()) {
                have.put(kind, at.stream().mapToInt(s -> s.pool().get(kind).size()).min().orElse(0));
            }
            levels.add(new LevelDto(level, at.size(), want.get(Kind.EASY), want.get(Kind.MEDIUM), want.get(Kind.HARD),
                    have.get(Kind.EASY), have.get(Kind.MEDIUM), have.get(Kind.HARD)));
            if (at.isEmpty() || plan.bank().isEmpty()) {
                continue;
            }
            for (Kind kind : Kind.values()) {
                if (have.get(kind) < want.get(kind)) {
                    warnings.add("Nivel " + level + ": doar " + have.get(kind) + " " + kindName(kind, have.get(kind))
                            + " nevăzute (trebuie " + want.get(kind) + "); se completează cu întrebări de alt tip.");
                }
            }
            int fewest = at.stream().mapToInt(Student::unseen).min().orElse(0);
            if (fewest < plan.count()) {
                warnings.add("Nivel " + level + ": unii elevi primesc doar "
                        + RoCount.of(fewest, "întrebare", "întrebări") + " (atâtea nevăzute are banca).");
            }
        }
        return new PreviewDto(students, levels, plan.bank().size(), warnings);
    }

    private static String kindName(Kind kind, int n) {
        return switch (kind) {
            case EASY -> n == 1 ? "ușoară" : "ușoare";
            case MEDIUM -> n == 1 ? "medie" : "medii";
            case HARD -> n == 1 ? "grea" : "grele";
        };
    }

    // --- the homework ---

    /**
     * One test per student, at their level, published and given to them alone with this deadline. One transaction: a
     * refused homework (a past deadline) or a student with no unseen question leaves nothing behind.
     */
    @Transactional
    public CreatedDto create(Long classId, CreateRequest request) {
        Plan plan = plan(classId, request.chapterIds(), request.count(), request.overrides());
        String title = request.title().strip();
        String codes = plan.chapters().stream().map(EnChapter::getCode).collect(Collectors.joining(", "));
        Long homeworkId = jdbc.queryForObject("""
                insert into differentiated_homework (school_class_id, title, question_count, chapter_ids, due_at, created_by)
                values (:classId, :title, :count, cast(:chapters as bigint[]), :dueAt, :by) returning id
                """, new MapSqlParameterSource("classId", classId).addValue("title", title)
                .addValue("count", request.count())
                .addValue("chapters", "{" + plan.chapters().stream().map(c -> String.valueOf(c.getId()))
                        .collect(Collectors.joining(",")) + "}")
                .addValue("dueAt", Timestamp.from(request.dueAt()))
                .addValue("by", scope.currentUserId()), Long.class);
        int questions = 0;
        int[] perLevel = new int[4];
        List<Student> moved = new ArrayList<>(); // by the teacher, away from the level the mastery map gave them
        for (Student student : plan.students()) {
            List<Long> picked = DifferentiationRules.pick(student.level(), plan.count(), student.pool());
            if (picked.isEmpty()) {
                throw new InvalidAssignmentException("Pentru " + student.user().getFullName()
                        + " nu mai e nicio întrebare nevăzută pe capitolele alese.");
            }
            // The homework's own title: the student reads it everywhere (their list, the bell, the reminder email), so
            // never with their name in it. The teacher's pages fold the copies into one row per homework instead.
            Quiz quiz = quizAdminService.createQuiz(QuizSettings.generated(
                    title.length() > 200 ? title.substring(0, 200) : title, "Temă pe " + codes + ".", classId));
            int position = 0;
            for (Long itemId : picked) {
                QuizItem copy = quizAdminService.copyItemInto(itemId, quiz.getId(), position++);
                pinChapters(copy, plan.bank().get(itemId));
            }
            quizAdminService.setPublished(quiz.getId(), true);
            Assignment homework = assignmentService.createForStudents(quiz.getId(), classId,
                    List.of(student.user().getId()), request.dueAt(), null, true);
            MapSqlParameterSource row = new MapSqlParameterSource("assignment", homework.getId())
                    .addValue("student", student.user().getId()).addValue("quiz", quiz.getId())
                    .addValue("homework", homeworkId).addValue("level", student.level())
                    .addValue("overridden", student.overridden());
            jdbc.update("update assignments set differentiated = true where id = :assignment", row);
            jdbc.update("""
                    insert into assignment_student_quizzes (assignment_id, student_id, quiz_id, homework_id, level, level_overridden)
                    values (:assignment, :student, :quiz, :homework, :level, :overridden)
                    """, row);
            questions += picked.size();
            perLevel[student.level()]++;
            if (student.overridden()) {
                moved.add(student);
            }
        }
        String journalLabel = title + " · " + plan.schoolClass().getName();
        auditLog.record(AuditEvent.of(AuditAction.HOMEWORK_DIFFERENTIATED, homeworkId, journalLabel)
                .details(RoCount.of(plan.students().size(), "elev", "elevi") + " pe " + codes + ", câte "
                        + RoCount.of(plan.count(), "întrebare", "întrebări") + ": nivel 1: " + perLevel[1]
                        + ", nivel 2: " + perLevel[2] + ", nivel 3: " + perLevel[3]
                        + (moved.isEmpty() ? "" : "; mutați de profesor: " + RoCount.of(moved.size(), "elev", "elevi"))));
        // The journal never holds a name (it is read when shown, so an erasure reaches it): one line per student moved.
        for (Student student : moved) {
            auditLog.record(AuditEvent.of(AuditAction.HOMEWORK_DIFFERENTIATED, homeworkId, journalLabel)
                    .about(student.user())
                    .details("mutat de profesor → nivel " + student.level()));
        }
        return new CreatedDto(homeworkId, plan.students().size(), questions);
    }

    /** A copied question leaves its heading behind, so the EN chapters it had there are pinned on the copy. */
    private void pinChapters(QuizItem copy, BankItem source) {
        copy.placeInSection(null);
        copy.pointToEnChapter(source.itemChapter());
        itemRepository.save(copy);
        List<QuizItemPart> parts = partRepository.findByItemIdOrderByPosition(copy.getId());
        for (int i = 0; i < parts.size() && i < source.partChapters().size(); i++) {
            parts.get(i).pointToEnChapter(source.partChapters().get(i));
            partRepository.save(parts.get(i));
        }
    }

    // --- the teacher's views ---

    /** The differentiated homeworks of the teacher's classes (an ADMIN's: all), newest first. */
    @Transactional(readOnly = true)
    public List<HomeworkDto> list() {
        boolean everyone = !scope.restricted();
        Long me = scope.currentUserId();
        return jdbc.query("""
                select h.id, h.title, h.school_class_id, c.name as class_name, h.due_at,
                       c.archived_at is not null as class_archived,
                       count(q.student_id) as students,
                       count(q.student_id) filter (where exists (
                           select 1 from quiz_attempts a where a.quiz_id = q.quiz_id and a.student_id = q.student_id
                              and a.mode = 'TEST' and a.submitted_at is not null)) as handed_in,
                       coalesce(array_agg(q.assignment_id order by q.assignment_id)
                                filter (where q.assignment_id is not null), '{}') as assignment_ids,
                       coalesce(array_agg(q.quiz_id order by q.quiz_id)
                                filter (where q.quiz_id is not null), '{}') as quiz_ids
                  from differentiated_homework h
                  join school_classes c on c.id = h.school_class_id
                  left join assignment_student_quizzes q on q.homework_id = h.id
                 where :everyone or c.teacher_id = :me
                 group by h.id, c.id
                 order by h.created_at desc, h.id desc
                """, new MapSqlParameterSource("everyone", everyone).addValue("me", me == null ? -1L : me),
                (rs, n) -> new HomeworkDto(rs.getLong("id"), rs.getString("title"), rs.getLong("school_class_id"),
                        rs.getString("class_name"), rs.getTimestamp("due_at").toInstant(), rs.getInt("students"),
                        rs.getInt("handed_in"), List.of((Long[]) rs.getArray("assignment_ids").getArray()),
                        List.of((Long[]) rs.getArray("quiz_ids").getArray()), rs.getBoolean("class_archived")));
    }

    /**
     * The result per level: each student's best graded share on their own set, the level's average, and who should go
     * up a level next time. Another teacher's homework is a 404.
     */
    @Transactional(readOnly = true)
    public LevelsDto levels(Long homeworkId) {
        Map<String, Object> head = jdbc.query("""
                select h.title, h.school_class_id, c.name as class_name, h.due_at, h.question_count, h.chapter_ids
                  from differentiated_homework h join school_classes c on c.id = h.school_class_id where h.id = :id
                """, new MapSqlParameterSource("id", homeworkId), rs -> {
            if (!rs.next()) {
                return null;
            }
            Map<String, Object> m = new HashMap<>();
            m.put("title", rs.getString("title"));
            m.put("classId", rs.getLong("school_class_id"));
            m.put("className", rs.getString("class_name"));
            m.put("dueAt", rs.getTimestamp("due_at").toInstant());
            m.put("count", rs.getInt("question_count"));
            m.put("chapters", List.of((Long[]) rs.getArray("chapter_ids").getArray()));
            return m;
        });
        if (head == null) {
            throw new ContentNotFoundException("DifferentiatedHomework", homeworkId);
        }
        scope.requireClass((Long) head.get("classId"));
        @SuppressWarnings("unchecked")
        List<Long> chapterIds = (List<Long>) head.get("chapters");
        List<String> chapters = chapterRepository.findAllById(chapterIds).stream()
                .sorted(Comparator.comparingInt(EnChapter::getPosition))
                .map(c -> c.getCode() + " " + c.getTitle()).toList();
        Map<Integer, List<StudentResultDto>> byLevel = new TreeMap<>();
        jdbc.query("""
                select q.student_id, u.full_name, q.assignment_id, q.quiz_id, q.level, q.level_overridden,
                       exists (select 1 from quiz_attempts a where a.quiz_id = q.quiz_id and a.student_id = q.student_id
                                  and a.mode = 'TEST' and a.submitted_at is not null) as handed_in,
                       (select max(a.score) from quiz_attempts a where a.quiz_id = q.quiz_id and a.student_id = q.student_id
                           and a.mode = 'TEST' and a.status = 'GRADED' and a.score is not null) as best,
                       (select coalesce(sum(i.points), 0) from quiz_items i
                         where i.quiz_id = q.quiz_id and i.deleted_at is null) as max_score
                  from assignment_student_quizzes q join users u on u.id = q.student_id
                 where q.homework_id = :id
                 order by q.level, u.full_name
                """, new MapSqlParameterSource("id", homeworkId), rs -> {
            int level = rs.getInt("level");
            Number best = (Number) rs.getObject("best");
            int max = rs.getInt("max_score");
            Integer percent = best == null || max == 0 ? null : (int) Math.round(100.0 * best.intValue() / max);
            byLevel.computeIfAbsent(level, k -> new ArrayList<>()).add(new StudentResultDto(rs.getLong("student_id"),
                    rs.getString("full_name"), rs.getLong("assignment_id"), rs.getLong("quiz_id"),
                    rs.getBoolean("level_overridden"), rs.getBoolean("handed_in"), percent,
                    percent != null && DifferentiationRules.suggestUp(level, percent)));
        });
        List<LevelResultDto> levels = new ArrayList<>();
        byLevel.forEach((level, students) -> {
            List<Integer> graded = students.stream().map(StudentResultDto::percent).filter(p -> p != null).toList();
            Integer average = graded.isEmpty() ? null
                    : (int) Math.round(graded.stream().mapToInt(Integer::intValue).average().orElse(0));
            levels.add(new LevelResultDto(level, average, students));
        });
        return new LevelsDto(homeworkId, (String) head.get("title"), (String) head.get("className"),
                (java.time.Instant) head.get("dueAt"), (Integer) head.get("count"), chapters, levels);
    }
}
