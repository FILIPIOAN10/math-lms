package ro.mathlms.simulation;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.assignment.AssignmentService;
import ro.mathlms.content.ContentNotFoundException;
import ro.mathlms.content.Enrollment;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.content.SchoolClass;
import ro.mathlms.enchapter.EnChapter;
import ro.mathlms.mistakes.MistakeDtos.ChapterGroupDto;
import ro.mathlms.mistakes.MistakeNotebookService;
import ro.mathlms.notification.NotificationService;
import ro.mathlms.notification.NotificationType;
import ro.mathlms.quiz.AttemptMode;
import ro.mathlms.quiz.EnChapterLinks;
import ro.mathlms.quiz.ItemResponse;
import ro.mathlms.quiz.ItemResponseRepository;
import ro.mathlms.quiz.QuestionNumbers;
import ro.mathlms.quiz.Quiz;
import ro.mathlms.quiz.QuizAdminService;
import ro.mathlms.quiz.QuizSettings;
import ro.mathlms.quiz.QuizAttempt;
import ro.mathlms.quiz.QuizAttemptRepository;
import ro.mathlms.quiz.AttemptGradingService;
import ro.mathlms.quiz.QuizAttemptService;
import ro.mathlms.quiz.QuizAttemptStatus;
import ro.mathlms.quiz.QuizItem;
import ro.mathlms.quiz.QuizItemPart;
import ro.mathlms.quiz.QuizItemPartRepository;
import ro.mathlms.quiz.QuizItemRepository;
import ro.mathlms.quiz.QuizItemType;
import ro.mathlms.quiz.QuizOption;
import ro.mathlms.quiz.QuizOptionRepository;
import ro.mathlms.quiz.QuizRepository;
import ro.mathlms.quiz.StudentQuizDtos.StartedAttemptDto;
import ro.mathlms.simulation.EnSimulationGenerator.Candidate;
import ro.mathlms.simulation.EnSimulationGenerator.Paper;
import ro.mathlms.simulation.EnSimulationGenerator.Section;
import ro.mathlms.simulation.SimulationDtos.ItemTimeDto;
import ro.mathlms.simulation.SimulationDtos.LostChapterDto;
import ro.mathlms.simulation.SimulationDtos.SectionTimeDto;
import ro.mathlms.simulation.SimulationDtos.SelfGradeItemDto;
import ro.mathlms.simulation.SimulationDtos.SelfGradePartDto;
import ro.mathlms.simulation.SimulationDtos.SelfGradeRequest;
import ro.mathlms.simulation.SimulationDtos.SelfGradeSheetDto;
import ro.mathlms.simulation.SimulationDtos.SimulationHistoryDto;
import ro.mathlms.simulation.SimulationDtos.SimulationReportDto;
import ro.mathlms.simulation.SimulationDtos.SimulationSettingsDto;
import ro.mathlms.simulation.SimulationDtos.SimulationSummaryDto;
import ro.mathlms.simulation.SimulationDtos.StartedSimulationDto;
import ro.mathlms.studyplan.EnGoalService;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.DayOfWeek;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Simulare EN (6.3): one button gives the student a 120-minute paper made from the bank ({@link EnSimulationGenerator}),
 * written with the usual test page (server clock, autosave, offline queue). SUBIECTUL I and II are marked at hand-in;
 * SUBIECTUL III is graded by the student against the barem (class setting SELF) or by the teacher (TEACHER) - the paper
 * waits in the grading queue either way, so the teacher may always look. The grade is (points + 10) / 10, the points
 * scaled to 90 when the bank's questions are not worth 5 each.
 */
@Service
public class EnSimulationService {

    public static final int MINUTES = 120;
    public static final int EN_POINTS = 90;
    public static final ZoneId ZONE = ZoneId.of("Europe/Bucharest");
    /** The recommended minutes per section (I, II, III); the remaining ten are for reading it all again. */
    public static final Map<Section, Integer> RECOMMENDED = Map.of(Section.I, 20, Section.II, 35, Section.III, 55);

    /** What a simulation's description says once the student it was made for has been erased (V122 writes the same). */
    public static final String ANONYMOUS_DESCRIPTION = "Simulare EN generată din bancă.";

    /** The description of a student's simulation test. It names them, so an erasure has to find it again. */
    public static String descriptionFor(String studentName) {
        return "Simulare EN generată din bancă pentru " + studentName + ".";
    }

    private final NamedParameterJdbcTemplate jdbc;
    private final UserRepository userRepository;
    private final EnrollmentRepository enrollmentRepository;
    private final QuizRepository quizRepository;
    private final QuizItemRepository itemRepository;
    private final QuizOptionRepository optionRepository;
    private final QuizItemPartRepository partRepository;
    private final QuizAttemptRepository attemptRepository;
    private final ItemResponseRepository responseRepository;
    private final QuizAdminService quizAdminService;
    private final QuizAttemptService attemptService;
    private final AttemptGradingService gradingService;
    private final AssignmentService assignmentService;
    private final EnChapterLinks enChapterLinks;
    private final MistakeNotebookService mistakes;
    private final NotificationService notifications;
    private final EnGoalService goals;
    private final Clock clock;

    public EnSimulationService(NamedParameterJdbcTemplate jdbc, UserRepository userRepository,
                               EnrollmentRepository enrollmentRepository, QuizRepository quizRepository,
                               QuizItemRepository itemRepository, QuizOptionRepository optionRepository,
                               QuizItemPartRepository partRepository, QuizAttemptRepository attemptRepository,
                               ItemResponseRepository responseRepository, QuizAdminService quizAdminService,
                               QuizAttemptService attemptService, AttemptGradingService gradingService,
                               AssignmentService assignmentService,
                               EnChapterLinks enChapterLinks, MistakeNotebookService mistakes,
                               NotificationService notifications, EnGoalService goals, Clock clock) {
        this.jdbc = jdbc;
        this.userRepository = userRepository;
        this.enrollmentRepository = enrollmentRepository;
        this.quizRepository = quizRepository;
        this.itemRepository = itemRepository;
        this.optionRepository = optionRepository;
        this.partRepository = partRepository;
        this.attemptRepository = attemptRepository;
        this.responseRepository = responseRepository;
        this.quizAdminService = quizAdminService;
        this.attemptService = attemptService;
        this.gradingService = gradingService;
        this.assignmentService = assignmentService;
        this.enChapterLinks = enChapterLinks;
        this.mistakes = mistakes;
        this.notifications = notifications;
        this.goals = goals;
        this.clock = clock;
    }

    /** The EN grade of a paper: (points + 10) / 10, points scaled to 90, two decimals (62 of 90 → 7.20). */
    public static double grade(int score, int maxScore) {
        if (maxScore <= 0) {
            return 1.0;
        }
        BigDecimal points = BigDecimal.valueOf(score).multiply(BigDecimal.valueOf(EN_POINTS))
                .divide(BigDecimal.valueOf(maxScore), 4, RoundingMode.HALF_UP);
        return points.add(BigDecimal.TEN).divide(BigDecimal.TEN, 2, RoundingMode.HALF_UP).doubleValue();
    }

    // ---------------------------------------------------------------- start

    /**
     * Starts a simulation, or resumes the one still running. Refused (409) over the class's weekly limit, and when the
     * bank cannot fill a section - then the teacher is told which one.
     */
    @Transactional(noRollbackFor = SimulationException.class) // the teacher's notice stays when the bank is short
    public StartedSimulationDto start(String studentEmail) {
        User student = requireStudent(studentEmail);
        // Two taps start one simulation: the second waits here, then finds the first one running and resumes it.
        userRepository.lockById(student.getId());
        for (QuizAttempt a : attemptRepository.findByStudentIdOrderByStartedAtDesc(student.getId())) {
            if (a.isSimulation() && a.getStatus() == QuizAttemptStatus.IN_PROGRESS
                    && !a.isOverdue(Instant.now(clock), Duration.ZERO)) {
                return new StartedSimulationDto(a.getId(), a.getQuiz().getId(), true);
            }
        }
        SchoolClass schoolClass = classOf(student);
        SimulationSettingsDto settings = settings(schoolClass.getId());
        int done = doneThisWeek(student.getId());
        if (done >= settings.perWeek()) {
            throw new SimulationException(settings.perWeek() == 0
                    ? "Profesorul nu a pornit simulările pentru clasa ta."
                    : "Ai făcut deja " + done + " " + (done == 1 ? "simulare" : "simulări")
                    + " săptămâna aceasta (limita e " + settings.perWeek() + "). Revino luni.");
        }
        long seed = Objects.hash(student.getId(), Instant.now(clock).toEpochMilli());
        Map<Long, QuizItem> byId = new HashMap<>();
        Map<Long, EnChapter> chapterOf = new HashMap<>();
        List<Candidate> bank = candidates(student, schoolClass, byId, chapterOf);
        Paper paper = EnSimulationGenerator.generate(bank, seed);
        if (!paper.missing().isEmpty()) {
            tellTeacher(student, schoolClass, paper.missing());
            throw new SimulationException("Banca nu are încă destule întrebări pentru "
                    + paper.missing().stream().map(Section::heading).collect(Collectors.joining(", "))
                    + ". Profesorul tău a fost anunțat să mai adauge.");
        }
        // Numbered per student ("Simularea 3"), not stamped with the hour: the simulation lists show the date already
        Quiz quiz = quizAdminService.createQuiz(new QuizSettings(
                "Simularea " + (doneEver(student.getId()) + 1), descriptionFor(student.getFullName()),
                schoolClass.getId(), MINUTES, false, null, 1));
        quiz.ownedBy(schoolClass.getTeacherId());
        quiz.markSimulation();
        quizRepository.save(quiz);
        int position = 0;
        for (Section section : Section.values()) {
            for (Long itemId : paper.items(section)) {
                QuizItem copy = quizAdminService.copyItemInto(itemId, quiz.getId(), position++);
                copy.placeInSection(section.heading());
                copy.pointToEnChapter(chapterOf.get(itemId));
                itemRepository.save(copy);
            }
        }
        quizAdminService.setPublished(quiz.getId(), true);
        assignmentService.createForStudents(quiz.getId(), schoolClass.getId(), List.of(student.getId()),
                Instant.now(clock).plus(Duration.ofDays(7)), null, false);
        StartedAttemptDto started = attemptService.startAttempt(quiz.getId(), student.getEmail(), AttemptMode.TEST);
        QuizAttempt attempt = attemptRepository.findById(started.attemptId()).orElseThrow();
        attempt.markSimulation(seed);
        attemptRepository.save(attempt);
        return new StartedSimulationDto(attempt.getId(), quiz.getId(), false);
    }

    /**
     * Every answerable question of the bank (the class teacher's published tests and templates), by section: a grila
     * where its test has it (SUBIECTUL II is made of grile at the exam too), SUBIECTUL I when its test does not say.
     */
    private List<Candidate> candidates(User student, SchoolClass schoolClass, Map<Long, QuizItem> byId,
                                       Map<Long, EnChapter> chapterOf) {
        // the class teacher's own, no drafts (a class without a teacher: the tests nobody owns)
        List<Long> quizIds = quizRepository.findSimulationBankIds(schoolClass.getTeacherId());
        if (quizIds.isEmpty()) {
            return List.of();
        }
        List<QuizItem> items = itemRepository.findByQuizIdIn(quizIds).stream()
                .filter(i -> i.getDeletedAt() == null).toList();
        List<Long> ids = items.stream().map(QuizItem::getId).toList();
        Map<Long, List<QuizOption>> options = ids.isEmpty() ? Map.of()
                : optionRepository.findByItemIdInOrderByItemIdAscPositionAsc(ids).stream()
                        .collect(Collectors.groupingBy(o -> o.getItem().getId()));
        Set<Long> withParts = ids.isEmpty() ? Set.of()
                : partRepository.findByItemIdInOrderByItemIdAscPositionAsc(ids).stream()
                        .map(p -> p.getItem().getId()).collect(Collectors.toSet());
        Set<String> seen = seenStatements(student);
        Set<Long> weak = weakChapters(student);
        EnChapterLinks.Snapshot links = enChapterLinks.snapshot();
        Set<String> taken = new HashSet<>();
        List<Candidate> bank = new ArrayList<>();
        // EN papers first: a homework's copy of their question has lost the heading, and only the first copy counts
        List<List<QuizItem>> tests = items.stream().collect(Collectors.groupingBy(i -> i.getQuiz().getId())).values()
                .stream().sorted(Comparator.<List<QuizItem>, Boolean>comparing(
                                t -> t.stream().noneMatch(i -> QuestionNumbers.isEnSubject(i.getSection())))
                        .thenComparing(t -> t.get(0).getQuiz().getId())).toList();
        for (List<QuizItem> quizItems : tests) {
            List<QuizItem> ordered = quizItems.stream().sorted(Comparator.comparingInt(QuizItem::getPosition)).toList();
            EnChapterLinks.Resolved resolved = links.resolve(ordered);
            Map<Long, String> numbers = QuestionNumbers.of(ordered); // "II.3" under SUBIECTUL al II-lea
            for (QuizItem item : ordered) {
                Section section = switch (item.getType()) {
                    case SINGLE_CHOICE -> options.getOrDefault(item.getId(), List.of()).stream()
                            .noneMatch(QuizOption::isCorrect) ? null
                            : numbers.get(item.getId()).startsWith("II.") ? Section.II : Section.I;
                    case NUMERIC -> item.getNumericAnswer() != null ? Section.II : null;
                    case OPEN -> withParts.contains(item.getId()) || item.getSolution() != null ? Section.III : null;
                };
                // a copy of the same statement (a test and its copy) is offered once
                if (section == null || !taken.add(normalized(item.getStatement()))) {
                    continue;
                }
                EnChapter chapter = resolved.itemChapter(item);
                byId.put(item.getId(), item);
                chapterOf.put(item.getId(), chapter);
                Long chapterId = chapter == null ? null : chapter.getId();
                bank.add(new Candidate(item.getId(), section, chapterId, seen.contains(normalized(item.getStatement())),
                        chapterId != null && weak.contains(chapterId), item.getType() == QuizItemType.SINGLE_CHOICE));
            }
        }
        return bank;
    }

    /** The statements of every question in a test the student started (simulations included). */
    private Set<String> seenStatements(User student) {
        Set<Long> quizIds = attemptRepository.findByStudentIdOrderByStartedAtDesc(student.getId()).stream()
                .map(a -> a.getQuiz().getId()).collect(Collectors.toSet());
        if (quizIds.isEmpty()) {
            return Set.of();
        }
        return itemRepository.findByQuizIdIn(quizIds).stream().map(i -> normalized(i.getStatement()))
                .collect(Collectors.toSet());
    }

    /** The chapters with open mistakes in the student's notebook (6.1). */
    private Set<Long> weakChapters(User student) {
        return mistakes.notebook(student.getEmail(), "open", null).chapters().stream()
                .map(ChapterGroupDto::chapterId).filter(Objects::nonNull).collect(Collectors.toSet());
    }

    private static String normalized(String statement) {
        return statement == null ? "" : statement.strip().replaceAll("\\s+", " ").toLowerCase(Locale.ROOT);
    }

    private void tellTeacher(User student, SchoolClass schoolClass, List<Section> missing) {
        String sections = missing.stream().map(Section::heading).collect(Collectors.joining(", "));
        List<User> recipients = schoolClass.getTeacherId() == null
                ? userRepository.findByRole(Role.ADMIN)
                : userRepository.findById(schoolClass.getTeacherId()).stream().toList();
        for (User teacher : recipients) {
            notifications.notify(teacher, NotificationType.SIMULATION_BANK_SHORT,
                    "Banca nu ajunge pentru o simulare EN",
                    student.getFullName() + " a cerut o simulare, dar lipsesc întrebări pentru " + sections
                            + " (câte 6 pe subiect, pe capitole diferite). Se iau din testele publicate și din șabloane, nu din ciorne.",
                    "/admin/question-bank");
        }
    }

    /** Every simulation the student started, to number the next one. */
    private int doneEver(Long studentId) {
        Integer count = jdbc.queryForObject("SELECT count(*) FROM quiz_attempts WHERE student_id = :student AND simulation",
                new MapSqlParameterSource("student", studentId), Integer.class);
        return count == null ? 0 : count;
    }

    private int doneThisWeek(Long studentId) {
        Instant monday = Instant.now(clock).atZone(ZONE).toLocalDate()
                .with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)).atStartOfDay(ZONE).toInstant();
        Integer count = jdbc.queryForObject("""
                SELECT count(*) FROM quiz_attempts WHERE student_id = :student AND simulation AND started_at >= :from""",
                new MapSqlParameterSource("student", studentId).addValue("from", java.sql.Timestamp.from(monday)),
                Integer.class);
        return count == null ? 0 : count;
    }

    // ---------------------------------------------------------------- time per question

    /**
     * Adds the seconds the browser measured per question (deltas). The total stored is capped at the real time since
     * the start (plus a minute for the network): a client cannot inflate it.
     */
    @Transactional
    public void addTime(String studentEmail, Long attemptId, Map<Long, Integer> deltas) {
        QuizAttempt attempt = attemptRepository.findById(attemptId)
                .filter(a -> a.getStudent().getEmail().equals(studentEmail))
                .orElseThrow(() -> new ContentNotFoundException("Încercarea nu există."));
        if (attempt.getStatus() != QuizAttemptStatus.IN_PROGRESS || deltas == null || deltas.isEmpty()) {
            return;
        }
        Set<Long> itemIds = itemRepository.findByQuizIdOrderByPosition(attempt.getQuiz().getId()).stream()
                .map(QuizItem::getId).collect(Collectors.toSet());
        long elapsed = Duration.between(attempt.getStartedAt(), Instant.now(clock)).getSeconds() + 60;
        Integer stored = jdbc.queryForObject("SELECT COALESCE(SUM(seconds), 0) FROM item_time_spent WHERE attempt_id = :a",
                Map.of("a", attemptId), Integer.class);
        long room = Math.max(0, elapsed - (stored == null ? 0 : stored));
        for (Map.Entry<Long, Integer> delta : deltas.entrySet()) {
            if (!itemIds.contains(delta.getKey()) || delta.getValue() == null || delta.getValue() <= 0 || room <= 0) {
                continue;
            }
            int add = (int) Math.min(Math.min(delta.getValue(), 3600), room);
            room -= add;
            jdbc.update("""
                    INSERT INTO item_time_spent (attempt_id, item_id, seconds) VALUES (:a, :i, :s)
                    ON CONFLICT (attempt_id, item_id) DO UPDATE SET seconds = item_time_spent.seconds + EXCLUDED.seconds""",
                    new MapSqlParameterSource("a", attemptId).addValue("i", delta.getKey()).addValue("s", add));
        }
    }

    // ---------------------------------------------------------------- self-grading SUBIECTUL III

    @Transactional(readOnly = true)
    public SelfGradeSheetDto selfGradeSheet(String studentEmail, Long attemptId) {
        QuizAttempt attempt = requireOwnSimulation(studentEmail, attemptId);
        requireSelfGradable(attempt);
        List<QuizItem> items = itemRepository.findByQuizIdOrderByPosition(attempt.getQuiz().getId());
        Map<Long, String> numbers = QuestionNumbers.of(items);
        Map<Long, ItemResponse> responses = responsesOf(attempt);
        Map<Long, List<QuizItemPart>> parts = partsOf(items);
        List<SelfGradeItemDto> open = items.stream().filter(i -> i.getType() == QuizItemType.OPEN)
                .map(i -> new SelfGradeItemDto(i.getId(), numbers.get(i.getId()), i.getStatement(), i.getPoints(),
                        i.getSolution(), parts.getOrDefault(i.getId(), List.of()).stream()
                        .map(p -> new SelfGradePartDto(p.getId(), p.label(), p.getStatement(), p.getPoints(), p.getSolution()))
                        .toList(),
                        responses.containsKey(i.getId()) ? responses.get(i.getId()).photoIds() : List.of(), i.getVideoId()))
                .toList();
        return new SelfGradeSheetDto(attemptId, open);
    }

    /**
     * The student's points for SUBIECTUL III: never above a requirement's points; then the paper is graded. Its row is
     * locked first, so the same request sent twice (a double tap) is refused the second time.
     */
    @Transactional
    public SimulationReportDto selfGrade(String studentEmail, Long attemptId, SelfGradeRequest request) {
        QuizAttempt attempt = requireOwnSimulation(studentEmail, attemptRepository.findByIdForUpdate(attemptId));
        requireSelfGradable(attempt);
        List<QuizItem> items = itemRepository.findByQuizIdOrderByPosition(attempt.getQuiz().getId());
        Map<Long, List<QuizItemPart>> parts = partsOf(items);
        Map<Long, Integer> itemPoints = request.itemPoints() == null ? Map.of() : request.itemPoints();
        Map<Long, Integer> partPoints = request.partPoints() == null ? Map.of() : request.partPoints();
        for (QuizItem item : items) {
            if (item.getType() != QuizItemType.OPEN) {
                continue;
            }
            List<QuizItemPart> own = parts.getOrDefault(item.getId(), List.of());
            if (own.isEmpty()) {
                Integer points = itemPoints.get(item.getId());
                if (points == null || points < 0 || points > item.getPoints()) {
                    throw new SimulationException("Dă între 0 și " + item.getPoints() + " puncte la fiecare problemă.");
                }
                gradingService.gradeOpenResponse(attemptId, item.getId(), points, null);
            } else {
                Map<Long, Integer> grades = new LinkedHashMap<>();
                for (QuizItemPart part : own) {
                    Integer points = partPoints.get(part.getId());
                    if (points == null || points < 0 || points > part.getPoints()) {
                        throw new SimulationException("Cerința " + part.label() + ") are între 0 și " + part.getPoints()
                                + " puncte.");
                    }
                    grades.put(part.getId(), points);
                }
                gradingService.gradeOpenResponseParts(attemptId, item.getId(), grades, null);
            }
        }
        attempt.markSelfGraded();
        attemptRepository.save(attempt);
        gradingService.finalizeGrading(attemptId);
        return report(studentEmail, attemptId);
    }

    private void requireSelfGradable(QuizAttempt attempt) {
        if (attempt.getStatus() != QuizAttemptStatus.SUBMITTED) {
            throw new SimulationException("Simularea nu așteaptă autoevaluarea.");
        }
        SchoolClass schoolClass = attempt.getQuiz().getSchoolClass();
        if (schoolClass != null && "TEACHER".equals(settings(schoolClass.getId()).grading())) {
            throw new SimulationException("Subiectul al III-lea îl corectează profesorul.");
        }
    }

    // ---------------------------------------------------------------- history and report

    @Transactional(readOnly = true)
    public SimulationHistoryDto history(String studentEmail) {
        User student = requireStudent(studentEmail);
        SchoolClass schoolClass = classOrNull(student);
        SimulationSettingsDto settings = schoolClass == null ? new SimulationSettingsDto("SELF", 2) : settings(schoolClass.getId());
        return new SimulationHistoryDto(settings.perWeek(), Math.max(0, settings.perWeek() - doneThisWeek(student.getId())),
                settings.grading(), summaries(student.getId()));
    }

    /** The simulations of one student, for the parent and the teacher. */
    @Transactional(readOnly = true)
    public List<SimulationSummaryDto> summaries(Long studentId) {
        List<QuizAttempt> sims = attemptRepository.findByStudentIdOrderByStartedAtDesc(studentId).stream()
                .filter(QuizAttempt::isSimulation).toList();
        Map<Long, Integer> max = maxScores(sims);
        Map<Long, Integer> seconds = totalSeconds(sims);
        return sims.stream().map(a -> summary(a, max.getOrDefault(a.getQuiz().getId(), 0),
                seconds.getOrDefault(a.getId(), 0))).toList();
    }

    private SimulationSummaryDto summary(QuizAttempt a, int maxScore, int seconds) {
        Double grade = a.getStatus() == QuizAttemptStatus.GRADED && a.getScore() != null ? grade(a.getScore(), maxScore) : null;
        int minutes = a.getSubmittedAt() != null
                ? (int) Duration.between(a.getStartedAt(), a.getSubmittedAt()).toMinutes() : seconds / 60;
        return new SimulationSummaryDto(a.getId(), a.getQuiz().getId(), a.getStatus().name(), a.getStartedAt(),
                a.getScore(), maxScore, grade, a.isSimulationSelfGraded(), minutes);
    }

    @Transactional(readOnly = true)
    public SimulationReportDto report(String studentEmail, Long attemptId) {
        QuizAttempt attempt = requireOwnSimulation(studentEmail, attemptId);
        List<QuizItem> items = itemRepository.findByQuizIdOrderByPosition(attempt.getQuiz().getId());
        Map<Long, String> numbers = QuestionNumbers.of(items);
        Map<Long, ItemResponse> responses = responsesOf(attempt);
        Map<Long, Integer> seconds = new HashMap<>();
        jdbc.query("SELECT item_id, seconds FROM item_time_spent WHERE attempt_id = :a", Map.of("a", attemptId),
                rs -> {
                    seconds.put(rs.getLong("item_id"), rs.getInt("seconds"));
                });
        int max = items.stream().mapToInt(QuizItem::getPoints).sum();
        boolean graded = attempt.getStatus() == QuizAttemptStatus.GRADED && attempt.getScore() != null;

        Map<String, int[]> bySection = new LinkedHashMap<>(); // seconds, points, max
        List<ItemTimeDto> itemTimes = new ArrayList<>();
        EnChapterLinks.Resolved links = enChapterLinks.resolve(items);
        Map<Long, LostChapterDto> lost = new LinkedHashMap<>();
        for (QuizItem item : items) {
            Section section = sectionOf(item.getSection());
            String key = section == null ? "Altele" : section.heading();
            ItemResponse r = responses.get(item.getId());
            Integer awarded = r == null ? (graded ? Integer.valueOf(0) : null) : r.pointsForStudent();
            int s = seconds.getOrDefault(item.getId(), 0);
            int[] totals = bySection.computeIfAbsent(key, k -> new int[3]);
            totals[0] += s;
            totals[1] += awarded == null ? 0 : awarded;
            totals[2] += item.getPoints();
            itemTimes.add(new ItemTimeDto(item.getId(), numbers.get(item.getId()), key, s, awarded, item.getPoints()));
            if (awarded != null && awarded < item.getPoints()) {
                EnChapter chapter = links.itemChapter(item);
                if (chapter != null) {
                    LostChapterDto before = lost.get(chapter.getId());
                    lost.put(chapter.getId(), new LostChapterDto(chapter.getId(), chapter.getCode(), chapter.getTitle(),
                            (before == null ? 0 : before.lost()) + item.getPoints() - awarded));
                }
            }
        }
        List<SectionTimeDto> sections = bySection.entrySet().stream()
                .map(e -> new SectionTimeDto(e.getKey(), e.getValue()[0], recommended(e.getKey()), e.getValue()[1],
                        e.getValue()[2]))
                .toList();
        Double target = goals.goal(attempt.getStudent().getId()).map(EnGoalService.Goal::target).orElse(null);
        List<SimulationSummaryDto> previous = summaries(attempt.getStudent().getId()).stream()
                .filter(s -> !s.attemptId().equals(attemptId)).toList();
        boolean selfGradingOpen = attempt.getStatus() == QuizAttemptStatus.SUBMITTED
                && (attempt.getQuiz().getSchoolClass() == null
                || !"TEACHER".equals(settings(attempt.getQuiz().getSchoolClass().getId()).grading()));
        return new SimulationReportDto(attemptId, attempt.getQuiz().getId(), attempt.getStatus().name(),
                attempt.getScore(), max, graded ? grade(attempt.getScore(), max) : null,
                attempt.isSimulationSelfGraded(), target, previous, sections, itemTimes,
                lost.values().stream().sorted(Comparator.comparingInt(LostChapterDto::lost).reversed()).toList(),
                selfGradingOpen);
    }

    private static int recommended(String heading) {
        for (Section s : Section.values()) {
            if (s.heading().equals(heading)) {
                return RECOMMENDED.get(s);
            }
        }
        return 0;
    }

    static Section sectionOf(String heading) {
        if (heading == null) {
            return null;
        }
        for (Section s : Section.values()) {
            if (s.heading().equalsIgnoreCase(heading.strip())) {
                return s;
            }
        }
        return null;
    }

    // ---------------------------------------------------------------- class settings

    @Transactional(readOnly = true)
    public SimulationSettingsDto settings(Long classId) {
        List<SimulationSettingsDto> rows = jdbc.query(
                "SELECT simulation_grading, simulations_per_week FROM school_classes WHERE id = :id", Map.of("id", classId),
                (rs, n) -> new SimulationSettingsDto(rs.getString(1), rs.getInt(2)));
        if (rows.isEmpty()) {
            throw new ContentNotFoundException("Clasa nu există.");
        }
        return rows.get(0);
    }

    @Transactional
    public SimulationSettingsDto updateSettings(Long classId, SimulationSettingsDto request) {
        if (request == null || !List.of("SELF", "TEACHER").contains(request.grading())
                || request.perWeek() < 0 || request.perWeek() > 14) {
            throw new SimulationException("Alege autoevaluare sau profesor, și între 0 și 14 simulări pe săptămână.");
        }
        settings(classId);
        jdbc.update("UPDATE school_classes SET simulation_grading = :g, simulations_per_week = :w WHERE id = :id",
                new MapSqlParameterSource("g", request.grading()).addValue("w", request.perWeek()).addValue("id", classId));
        return settings(classId);
    }

    // ---------------------------------------------------------------- helpers

    private Map<Long, ItemResponse> responsesOf(QuizAttempt attempt) {
        return responseRepository.findByAttemptId(attempt.getId()).stream()
                .collect(Collectors.toMap(r -> r.getItem().getId(), Function.identity()));
    }

    private Map<Long, List<QuizItemPart>> partsOf(List<QuizItem> items) {
        if (items.isEmpty()) {
            return Map.of();
        }
        return partRepository.findByItemIdInOrderByItemIdAscPositionAsc(items.stream().map(QuizItem::getId).toList())
                .stream().collect(Collectors.groupingBy(p -> p.getItem().getId()));
    }

    private Map<Long, Integer> maxScores(List<QuizAttempt> attempts) {
        Set<Long> quizIds = attempts.stream().map(a -> a.getQuiz().getId()).collect(Collectors.toSet());
        if (quizIds.isEmpty()) {
            return Map.of();
        }
        return itemRepository.findByQuizIdIn(quizIds).stream().filter(i -> i.getDeletedAt() == null)
                .collect(Collectors.groupingBy(i -> i.getQuiz().getId(), Collectors.summingInt(QuizItem::getPoints)));
    }

    private Map<Long, Integer> totalSeconds(List<QuizAttempt> attempts) {
        if (attempts.isEmpty()) {
            return Map.of();
        }
        Map<Long, Integer> totals = new HashMap<>();
        jdbc.query("SELECT attempt_id, SUM(seconds) AS s FROM item_time_spent WHERE attempt_id IN (:ids) GROUP BY attempt_id",
                Map.of("ids", attempts.stream().map(QuizAttempt::getId).toList()),
                rs -> {
                    totals.put(rs.getLong("attempt_id"), rs.getInt("s"));
                });
        return totals;
    }

    private QuizAttempt requireOwnSimulation(String studentEmail, Long attemptId) {
        return requireOwnSimulation(studentEmail, attemptRepository.findById(attemptId));
    }

    private static QuizAttempt requireOwnSimulation(String studentEmail, Optional<QuizAttempt> attempt) {
        return attempt
                .filter(QuizAttempt::isSimulation)
                .filter(a -> a.getStudent().getEmail().equals(studentEmail))
                .orElseThrow(() -> new ContentNotFoundException("Simularea nu există."));
    }

    private SchoolClass classOf(User student) {
        SchoolClass c = classOrNull(student);
        if (c == null) {
            throw new SimulationException("Nu ești înscris încă într-o clasă: simularea se face din banca profesorului tău.");
        }
        return c;
    }

    private SchoolClass classOrNull(User student) {
        return enrollmentRepository.findByStudentIdFetchClass(student.getId()).stream()
                .map(Enrollment::getSchoolClass).min(Comparator.comparing(SchoolClass::getId)).orElse(null);
    }

    private User requireStudent(String email) {
        return userRepository.findByEmail(email).filter(u -> u.getRole() == Role.STUDENT)
                .orElseThrow(() -> new ContentNotFoundException("Nu există un elev cu acest cont."));
    }
}
