package ro.mathlms.mastery;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.content.ContentNotFoundException;
import ro.mathlms.content.Enrollment;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.content.SchoolClassRepository;
import ro.mathlms.enchapter.EnArea;
import ro.mathlms.enchapter.EnChapter;
import ro.mathlms.enchapter.EnChapterSlot;
import ro.mathlms.enchapter.EnChapterSlotRepository;
import ro.mathlms.enchapter.EnChapterRepository;
import ro.mathlms.enchapter.EnChapterService;
import ro.mathlms.enchapter.LessonLinks;
import ro.mathlms.mastery.MasteryCalculator.Answer;
import ro.mathlms.mastery.MasteryCalculator.Tally;
import ro.mathlms.mastery.MasteryDtos.CellDto;
import ro.mathlms.mastery.MasteryDtos.StudentRowDto;
import ro.mathlms.quiz.AttemptMode;
import ro.mathlms.quiz.EnChapterLinks;
import ro.mathlms.quiz.ItemResponse;
import ro.mathlms.quiz.ItemResponseRepository;
import ro.mathlms.quiz.QuizAttempt;
import ro.mathlms.quiz.QuizAttemptRepository;
import ro.mathlms.quiz.QuizAttemptStatus;
import ro.mathlms.quiz.QuizItem;
import ro.mathlms.quiz.QuizItemPart;
import ro.mathlms.quiz.QuizItemPartRepository;
import ro.mathlms.quiz.QuizItemRepository;
import ro.mathlms.quiz.Confidence;
import ro.mathlms.review.ReviewAnswer;
import ro.mathlms.review.ReviewAnswerRepository;
import ro.mathlms.user.User;

import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * The map of EN chapters (stage 4): how well a student does in each EN chapter page, from every question that points
 * at it (the teacher's choice, else the default for its place on the paper) - and, for a problem with requirements
 * a), b)..., from each requirement on its own, since they often test different chapters. Same rules as the class
 * chapters' map ({@link MasteryService}): the latest scored answer to each question counts; a handed-in test counts every
 * question (unanswered = 0; an open answer still waiting for the teacher does not count yet); practice and the daily
 * review count each answered grilă.
 */
@Service
public class EnMasteryService {

    /** One EN chapter for one student. {@code percent} null = nothing scored there yet; {@code ready} = its page has content. */
    public record EnChapterMasteryDto(Long chapterId, String code, String title, EnArea area, int earned, int possible,
                                      Integer percent, int questions, boolean ready) {
    }

    /**
     * „La ce stau prost?": one of the student's weakest EN chapters. {@code lessonChapterId} is the page to open (a
     * section opens its chapter, scrolled to {@code lessonSectionId}); {@code ready} = that page has content to read.
     */
    public record WeakSpotDto(Long chapterId, String code, String title, int percent, int questions, int recentWrong,
                              int recentAnswered, int sureWrong, Instant lastAnsweredAt, Long lessonChapterId,
                              Long lessonSectionId, boolean ready, Double gradeGain) {
    }

    /** A column of the teacher's grid. */
    public record EnChapterRefDto(Long id, String code, String title, EnArea area) {
    }

    /** The class grid: students × the EN chapters the class has met: algebra, then geometry, each in list order. */
    public record EnClassMasteryDto(List<EnChapterRefDto> chapters, List<StudentRowDto> students) {
    }

    private final EnrollmentRepository enrollmentRepository;
    private final SchoolClassRepository schoolClassRepository;
    private final EnChapterRepository chapterRepository;
    private final EnChapterService chapterService;
    private final EnChapterLinks links;
    private final QuizAttemptRepository attemptRepository;
    private final QuizItemRepository itemRepository;
    private final QuizItemPartRepository partRepository;
    private final ItemResponseRepository responseRepository;
    private final ReviewAnswerRepository reviewAnswerRepository;
    private LessonLinks lessonLinks;
    private EnChapterSlotRepository slotRepository;
    private Clock clock = Clock.systemUTC();

    /** „La ce stau prost?": set by Spring (setter, so the existing constructor and its callers stay as they are). */
    @Autowired
    void useForWeakSpots(LessonLinks lessonLinks, EnChapterSlotRepository slotRepository, Clock clock) {
        this.lessonLinks = lessonLinks;
        this.slotRepository = slotRepository;
        this.clock = clock;
    }

    /** Paper points per EN chapter code, from the places on the paper as the admin linked them. */
    @Transactional(readOnly = true)
    public Map<String, Double> examPoints() {
        Map<String, String> slotToCode = new HashMap<>();
        for (EnChapterSlot slot : slotRepository.findAllFetched()) {
            slotToCode.put(slot.getSlot(), slot.getChapter().getCode());
        }
        return EnPredictionCalculator.examPoints(slotToCode);
    }

    public EnMasteryService(EnrollmentRepository enrollmentRepository, SchoolClassRepository schoolClassRepository,
                            EnChapterRepository chapterRepository, EnChapterService chapterService, EnChapterLinks links,
                            QuizAttemptRepository attemptRepository, QuizItemRepository itemRepository,
                            QuizItemPartRepository partRepository, ItemResponseRepository responseRepository,
                            ReviewAnswerRepository reviewAnswerRepository) {
        this.enrollmentRepository = enrollmentRepository;
        this.schoolClassRepository = schoolClassRepository;
        this.chapterRepository = chapterRepository;
        this.chapterService = chapterService;
        this.links = links;
        this.attemptRepository = attemptRepository;
        this.itemRepository = itemRepository;
        this.partRepository = partRepository;
        this.responseRepository = responseRepository;
        this.reviewAnswerRepository = reviewAnswerRepository;
    }

    /** Every EN chapter, in list order, with this student's level (null where they have not met it yet). */
    @Transactional(readOnly = true)
    public List<EnChapterMasteryDto> forStudent(User student) {
        return forStudents(List.of(student)).get(student.getId());
    }

    /**
     * {@link #forStudent} for several students at once, with one read of their answers (the teacher's class view of
     * targets and estimates): student id → every EN chapter, in list order.
     */
    @Transactional(readOnly = true)
    public Map<Long, List<EnChapterMasteryDto>> forStudents(List<User> students) {
        return levels(students, answersOf(students.stream().map(User::getId).toList()));
    }

    /** One student's scored answers, each with the EN chapter it counts toward. */
    @Transactional(readOnly = true)
    public List<Answer> answers(Long studentId) {
        return answersOf(List.of(studentId));
    }

    private Map<Long, List<EnChapterMasteryDto>> levels(List<User> students, List<Answer> answers) {
        Map<Long, Map<Long, Tally>> tallies = MasteryCalculator.latestPerQuestion(answers);
        Set<Long> ready = chapterService.readyIds();
        List<EnChapter> chapters = chapterRepository.findAllByOrderByPositionAscIdAsc();
        Map<Long, List<EnChapterMasteryDto>> result = new HashMap<>();
        for (User student : students) {
            Map<Long, Tally> mine = tallies.getOrDefault(student.getId(), Map.of());
            result.put(student.getId(), chapters.stream()
                    .map(c -> {
                        Tally t = mine.getOrDefault(c.getId(), new Tally(0, 0, 0));
                        return new EnChapterMasteryDto(c.getId(), c.getCode(), c.getTitle(), c.getArea(), t.earned(),
                                t.possible(), t.percent(), t.questions(), ready.contains(c.getId()));
                    })
                    .toList());
        }
        return result;
    }

    /** Per EN chapter id, how many daily-review answers the student gave with "Știu sigur" that were wrong (V68). */
    @Transactional(readOnly = true)
    public Map<Long, Integer> sureMistakesPerChapter(User student) {
        return sureWrong(student);
    }

    /** A chapter the student has answers at; {@code weak} as in {@link WeakSpots}. */
    public record ChapterToWorkOn(Long chapterId, boolean weak) {
    }

    /**
     * Every EN chapter the student has met, in the order to work on them: the weak ones in the "start here" order of
     * {@link #weakSpots}, then the others, the lowest level first.
     */
    @Transactional(readOnly = true)
    public List<ChapterToWorkOn> workOrder(User student) {
        List<Answer> answers = answersOf(List.of(student.getId()));
        List<EnChapterMasteryDto> levels = levels(List.of(student), answers).get(student.getId());
        Set<Long> weak = WeakSpots.rankAll(answers, sureWrong(student), gradeGains(levels), clock.instant()).stream()
                .map(WeakSpots.Spot::chapterId).collect(Collectors.toCollection(LinkedHashSet::new));
        List<ChapterToWorkOn> order = new ArrayList<>(weak.stream().map(id -> new ChapterToWorkOn(id, true)).toList());
        levels.stream().filter(l -> l.percent() != null && !weak.contains(l.chapterId()))
                .sorted(Comparator.comparing(EnChapterMasteryDto::percent))
                .forEach(l -> order.add(new ChapterToWorkOn(l.chapterId(), false)));
        return order;
    }

    /** How much the estimated EN grade would rise with each chapter mastered. */
    private Map<Long, Double> gradeGains(List<EnChapterMasteryDto> levels) {
        return EnPredictionCalculator.gainPerChapter(levels, examPoints()).stream()
                .collect(Collectors.toMap(EnPrediction.Gain::chapterId, EnPrediction.Gain::gradeGain, (a, b) -> a));
    }

    /**
     * „La ce stau prost?": the student's weak EN chapters ({@link WeakSpots}) in the app's one "start here" order - the
     * biggest rise of the estimated EN grade first - with their lessons.
     */
    @Transactional(readOnly = true)
    public List<WeakSpotDto> weakSpots(User student) {
        List<Answer> answers = answersOf(List.of(student.getId())); // the levels and the ranking share one read
        Map<Long, Double> gains = gradeGains(levels(List.of(student), answers).get(student.getId()));
        List<WeakSpots.Spot> spots = WeakSpots.rank(answers, sureWrong(student), gains, clock.instant());
        if (spots.isEmpty()) {
            return List.of();
        }
        Set<Long> ready = chapterService.readyIds();
        Map<Long, EnChapter> chapters = chapterRepository.findAllById(spots.stream().map(WeakSpots.Spot::chapterId).toList())
                .stream().collect(Collectors.toMap(EnChapter::getId, Function.identity()));
        List<WeakSpotDto> result = new ArrayList<>();
        for (WeakSpots.Spot spot : spots) {
            EnChapter chapter = chapters.get(spot.chapterId());
            if (chapter == null) {
                continue;
            }
            LessonLinks.LessonLinkDto lesson = lessonLinks.ofId(chapter.getId(), chapter.getBookPage()).orElse(null);
            Long page = lesson == null ? chapter.getId() : lesson.chapterId();
            result.add(new WeakSpotDto(chapter.getId(), chapter.getCode(), chapter.getTitle(), spot.percent(),
                    spot.questions(), spot.recentWrong(), spot.recentAnswered(), spot.sureWrong(), spot.lastAnsweredAt(),
                    page, lesson == null ? null : lesson.sectionId(), ready.contains(page) || ready.contains(chapter.getId()),
                    spot.gradeGain() > 0 ? spot.gradeGain() : null));
        }
        return result;
    }

    /** Per EN chapter, the daily-review answers given with "Știu sigur" that were wrong (V68). */
    private Map<Long, Integer> sureWrong(User student) {
        List<ReviewAnswer> confident = reviewAnswerRepository.findByStudentIdIn(List.of(student.getId())).stream()
                .filter(r -> !r.isCorrect() && r.getConfidence() == Confidence.SURE).toList();
        if (confident.isEmpty()) {
            return Map.of();
        }
        Set<Long> quizIds = confident.stream().map(r -> r.getItem().getQuiz().getId()).collect(Collectors.toSet());
        Map<Long, List<QuizItem>> itemsByQuiz = itemRepository.findByQuizIdIn(quizIds).stream()
                .sorted(Comparator.comparingInt(QuizItem::getPosition).thenComparing(QuizItem::getId))
                .collect(Collectors.groupingBy(i -> i.getQuiz().getId()));
        EnChapterLinks.Snapshot snapshot = links.snapshot();
        Map<Long, EnChapterLinks.Resolved> byQuiz = new HashMap<>();
        Map<Long, Integer> counts = new HashMap<>();
        for (ReviewAnswer review : confident) {
            Long quizId = review.getItem().getQuiz().getId();
            EnChapter chapter = byQuiz.computeIfAbsent(quizId,
                    q -> snapshot.resolve(itemsByQuiz.getOrDefault(q, List.of()))).itemChapter(review.getItem());
            if (chapter != null) {
                counts.merge(chapter.getId(), 1, Integer::sum);
            }
        }
        return counts;
    }

    /** The teacher's grid: the class's students (alphabetical) × the EN chapters any of them has met. */
    @Transactional(readOnly = true)
    public EnClassMasteryDto forClass(Long schoolClassId) {
        if (!schoolClassRepository.existsById(schoolClassId)) {
            throw new ContentNotFoundException("SchoolClass", schoolClassId);
        }
        List<User> students = enrollmentRepository.findBySchoolClassIdFetchStudent(schoolClassId).stream()
                .map(Enrollment::getStudent)
                .filter(s -> !s.isErased())
                .sorted(Comparator.comparing(User::getFullName, String.CASE_INSENSITIVE_ORDER))
                .toList();
        Map<Long, Map<Long, Tally>> tallies = MasteryCalculator.latestPerQuestion(
                answersOf(students.stream().map(User::getId).toList()));
        Set<Long> met = tallies.values().stream().flatMap(m -> m.keySet().stream()).collect(Collectors.toSet());
        List<EnChapter> columns = chapterRepository.findAllByOrderByPositionAscIdAsc().stream()
                .filter(c -> met.contains(c.getId()))
                .sorted(Comparator.comparing(EnChapter::getArea)) // stable: the list order stays inside each area
                .toList();
        List<StudentRowDto> rows = students.stream().map(s -> {
            Map<Long, Tally> mine = tallies.getOrDefault(s.getId(), Map.of());
            return new StudentRowDto(s.getId(), s.getFullName(), columns.stream().map(c -> {
                Tally t = mine.getOrDefault(c.getId(), new Tally(0, 0, 0));
                return new CellDto(c.getId(), t.percent(), t.questions());
            }).toList());
        }).toList();
        return new EnClassMasteryDto(
                columns.stream().map(c -> new EnChapterRefDto(c.getId(), c.getCode(), c.getTitle(), c.getArea())).toList(),
                rows);
    }

    /**
     * The scored answers of these students, keyed by EN chapter. A requirement is its own "question" here: it is keyed
     * by its negated id, so it never collides with a question's id in {@link MasteryCalculator}.
     */
    private List<Answer> answersOf(List<Long> studentIds) {
        if (studentIds.isEmpty()) {
            return List.of();
        }
        List<QuizAttempt> attempts = attemptRepository.findByStudentIdsFetchQuiz(studentIds).stream()
                .filter(a -> a.getMode() == AttemptMode.PRACTICE || a.getStatus() != QuizAttemptStatus.IN_PROGRESS)
                .toList();
        List<ReviewAnswer> reviews = reviewAnswerRepository.findByStudentIdIn(studentIds);
        Set<Long> quizIds = attempts.stream().map(a -> a.getQuiz().getId()).collect(Collectors.toSet());
        reviews.forEach(r -> quizIds.add(r.getItem().getQuiz().getId()));
        if (quizIds.isEmpty()) {
            return List.of();
        }

        // Each quiz's questions in paper order (the default links follow it), its requirements, and their links.
        Map<Long, List<QuizItem>> itemsByQuiz = itemRepository.findByQuizIdIn(quizIds).stream()
                .sorted(Comparator.comparingInt(QuizItem::getPosition).thenComparing(QuizItem::getId))
                .collect(Collectors.groupingBy(i -> i.getQuiz().getId()));
        Map<Long, List<QuizItemPart>> partsByItem = partRepository.findByItemIdInOrderByItemIdAscPositionAsc(
                        itemsByQuiz.values().stream().flatMap(List::stream).map(QuizItem::getId).toList()).stream()
                .collect(Collectors.groupingBy(p -> p.getItem().getId()));
        EnChapterLinks.Snapshot snapshot = links.snapshot(); // read once for every quiz
        Map<Long, EnChapterLinks.Resolved> linksByQuiz = new HashMap<>();
        itemsByQuiz.forEach((quizId, items) -> linksByQuiz.put(quizId, snapshot.resolve(items)));

        Map<Long, Map<Long, ItemResponse>> responses = attempts.isEmpty() ? Map.of() : responseRepository
                .findByAttemptIdIn(attempts.stream().map(QuizAttempt::getId).toList()).stream()
                .collect(Collectors.groupingBy(r -> r.getAttempt().getId(),
                        Collectors.toMap(r -> r.getItem().getId(), Function.identity())));

        List<Answer> answers = new ArrayList<>();
        for (QuizAttempt attempt : attempts) {
            Long quizId = attempt.getQuiz().getId();
            EnChapterLinks.Resolved quizLinks = linksByQuiz.get(quizId);
            Instant at = attempt.getSubmittedAt() != null ? attempt.getSubmittedAt() : attempt.getStartedAt();
            Map<Long, ItemResponse> mine = responses.getOrDefault(attempt.getId(), Map.of());
            Long studentId = attempt.getStudent().getId();
            for (QuizItem item : itemsByQuiz.getOrDefault(quizId, List.of())) {
                ItemResponse response = mine.get(item.getId());
                List<QuizItemPart> parts = partsByItem.getOrDefault(item.getId(), List.of());
                if (parts.isEmpty()) {
                    EnChapter chapter = quizLinks.itemChapter(item);
                    Integer earned = MasteryService.earned(attempt, item, response);
                    if (chapter != null && earned != null) {
                        answers.add(new Answer(studentId, item.questionId(), chapter.getId(), item.getPoints(), earned, at));
                    }
                    continue;
                }
                for (QuizItemPart part : parts) {
                    EnChapter chapter = quizLinks.partChapter(part);
                    Integer earned = partEarned(attempt, response, part);
                    if (chapter != null && earned != null) {
                        answers.add(new Answer(studentId, -part.getId(), chapter.getId(), part.getPoints(), earned, at));
                    }
                }
            }
        }
        // The daily review asks grile again: each answer is worth the question's points when right.
        for (ReviewAnswer review : reviews) {
            QuizItem item = review.getItem();
            EnChapterLinks.Resolved quizLinks = linksByQuiz.get(item.getQuiz().getId());
            EnChapter chapter = quizLinks == null ? null : quizLinks.itemChapter(item);
            if (chapter != null) {
                answers.add(new Answer(review.getStudent().getId(), item.questionId(), chapter.getId(), item.getPoints(),
                        review.isCorrect() ? item.getPoints() : 0, review.getAnsweredAt()));
            }
        }
        return answers;
    }

    /**
     * Points on one requirement, or null when it does not count (yet): practice never scores open answers; in a test
     * the problem counts once the teacher has given points to every requirement (or the paper is graded - then a
     * requirement left without points is a 0). Half-graded, nothing counts: the autosave keeps what the teacher has
     * marked so far, which is not a grade yet - the same rule as a whole open answer in {@link MasteryService}.
     */
    static Integer partEarned(QuizAttempt attempt, ItemResponse response, QuizItemPart part) {
        if (attempt.getMode() == AttemptMode.PRACTICE) {
            return null;
        }
        boolean graded = attempt.getStatus() == QuizAttemptStatus.GRADED
                || (response != null && response.getAwardedPoints() != null);
        if (!graded) {
            return null;
        }
        Integer given = response == null ? null : response.getPartPoints().get(part.getId());
        return given != null ? given : 0;
    }
}
