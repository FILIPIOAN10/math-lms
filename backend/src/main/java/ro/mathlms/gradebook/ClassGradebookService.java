package ro.mathlms.gradebook;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.audit.AuditAction;
import ro.mathlms.audit.AuditEvent;
import ro.mathlms.audit.AuditLog;
import ro.mathlms.content.ContentNotFoundException;
import ro.mathlms.content.Enrollment;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.content.SchoolClass;
import ro.mathlms.content.SchoolClassRepository;
import ro.mathlms.quiz.Quiz;
import ro.mathlms.quiz.QuizAttemptRepository;
import ro.mathlms.quiz.QuizAttemptRepository.CountedGradeRow;
import ro.mathlms.quiz.QuizAttemptRepository.DatedGradeRow;
import ro.mathlms.quiz.QuizItemRepository;
import ro.mathlms.quiz.QuizMaxScore;
import ro.mathlms.quiz.QuizRepository;
import ro.mathlms.user.User;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * The gradebook of one class, for the teacher's own records (the school's catalog is another system): students down,
 * the class's tests across, each cell the grade that counts - the student's highest, as everywhere else in the app.
 * A test nobody in the class has a grade at is left out. Four queries whatever the size of the class.
 */
@Service
public class ClassGradebookService {

    /** One test of the class: a column. {@code date}: the newest counted paper's day (only for a period). */
    public record TestColumn(Long quizId, String title, long maxScore, LocalDate date) {
        public TestColumn(Long quizId, String title, long maxScore) {
            this(quizId, title, maxScore, null);
        }
    }

    /** The days a gradebook covers, both included; {@code label} names it in the file ("Semestrul I · 2026–2027"). */
    public record Period(LocalDate from, LocalDate to, String label) {

        private static final java.time.format.DateTimeFormatter DAY = java.time.format.DateTimeFormatter.ofPattern("dd.MM.yyyy");

        /**
         * The days from-to, named as a teacher would: "Semestrul I · 2026–2027" (1 Sep - 31 Jan), "Semestrul II ·
         * 2026–2027" (1 Feb - 31 Aug), otherwise "01.10.2026 – 15.11.2026". Both null = every paper (null period).
         * A missing end is open (the first paper ever / today's).
         */
        public static Period of(LocalDate from, LocalDate to) {
            if (from == null && to == null) {
                return null;
            }
            LocalDate start = from == null ? LocalDate.of(2000, 1, 1) : from;
            LocalDate end = to == null ? LocalDate.of(2999, 12, 31) : to;
            if (end.isBefore(start)) {
                throw new IllegalArgumentException("Perioada se termină înainte să înceapă.");
            }
            String label;
            if (from != null && to != null && from.getMonthValue() == 9 && from.getDayOfMonth() == 1
                    && to.equals(LocalDate.of(from.getYear() + 1, 1, 31))) {
                label = "Semestrul I · " + from.getYear() + "–" + (from.getYear() + 1);
            } else if (from != null && to != null && from.getMonthValue() == 2 && from.getDayOfMonth() == 1
                    && to.equals(LocalDate.of(from.getYear(), 8, 31))) {
                label = "Semestrul II · " + (from.getYear() - 1) + "–" + from.getYear();
            } else if (from == null) {
                label = "Până la " + DAY.format(end);
            } else if (to == null) {
                label = "De la " + DAY.format(start);
            } else {
                label = DAY.format(start) + " – " + DAY.format(end);
            }
            return new Period(start, end, label);
        }
    }

    /** What the file says when no period was chosen. */
    public static final String ALL_TIME = "Toate notele";

    /**
     * One student: a row. {@code grades.get(i)} belongs to {@code tests.get(i)}; null = no graded paper. {@code corrected}
     * the same way: the grade with what the student's corrections earned (V142), null = nothing earned. The averages and
     * the files use only {@code grades}.
     */
    public record StudentRow(Long studentId, String fullName, List<BigDecimal> grades, List<BigDecimal> corrected) {
        public StudentRow(Long studentId, String fullName, List<BigDecimal> grades) {
            this(studentId, fullName, grades, java.util.Collections.nCopies(grades.size(), null));
        }
    }

    public record Gradebook(String className, List<TestColumn> tests, List<StudentRow> students) {
    }

    private final SchoolClassRepository classRepository;
    private final EnrollmentRepository enrollmentRepository;
    private final QuizRepository quizRepository;
    private final QuizItemRepository itemRepository;
    private final QuizAttemptRepository attemptRepository;
    private final AuditLog audit;

    public ClassGradebookService(SchoolClassRepository classRepository, EnrollmentRepository enrollmentRepository,
                                 QuizRepository quizRepository, QuizItemRepository itemRepository,
                                 QuizAttemptRepository attemptRepository, AuditLog audit) {
        this.audit = audit;
        this.classRepository = classRepository;
        this.enrollmentRepository = enrollmentRepository;
        this.quizRepository = quizRepository;
        this.itemRepository = itemRepository;
        this.attemptRepository = attemptRepository;
    }

    /** The journal line for a downloaded gradebook: which class, which file, which days. */
    @Transactional
    public void recordExport(Long classId, String className, String format, Period period) {
        audit.record(AuditEvent.of(AuditAction.GRADEBOOK_EXPORTED, classId, className)
                .details(format.toUpperCase(java.util.Locale.ROOT) + " · " + (period == null ? ALL_TIME : period.label())));
    }

    @Transactional(readOnly = true)
    public Gradebook forClass(Long classId) {
        return forClass(classId, null);
    }

    /** {@code period} null = every paper ever; otherwise only the papers handed in on its days (school time zone). */
    @Transactional(readOnly = true)
    public Gradebook forClass(Long classId, Period period) {
        SchoolClass schoolClass = classRepository.findById(classId)
                .orElseThrow(() -> new ContentNotFoundException("SchoolClass", classId));
        List<User> students = enrollmentRepository.findBySchoolClassIdFetchStudent(classId).stream()
                .map(Enrollment::getStudent)
                .filter(student -> !student.isErased())
                .toList();
        List<Quiz> quizzes = quizRepository.findOfClass(classId);
        if (students.isEmpty() || quizzes.isEmpty()) {
            return new Gradebook(schoolClass.getName(), List.of(), rows(students, List.of(), Map.of(), Map.of()));
        }

        List<Long> quizIds = quizzes.stream().map(Quiz::getId).toList();
        Map<Long, Long> maxScores = itemRepository.sumPointsByQuiz(quizIds).stream()
                .collect(Collectors.toMap(QuizMaxScore::quizId, QuizMaxScore::maxScore));
        // quiz id -> student id -> the score that counts
        Map<Long, Map<Long, Integer>> scores = new HashMap<>();
        Map<Long, Map<Long, Integer>> earned = new HashMap<>(); // ...and what its corrections earned, where they did
        Map<Long, LocalDate> newest = new HashMap<>();
        List<Long> studentIds = students.stream().map(User::getId).toList();
        if (period == null) {
            for (CountedGradeRow row : attemptRepository.findCountedGrades(quizIds, studentIds)) {
                scores.computeIfAbsent(row.getQuizId(), id -> new HashMap<>()).put(row.getStudentId(), row.getScore());
                note(earned, row.getQuizId(), row.getStudentId(), row.getCorrected());
            }
        } else {
            for (DatedGradeRow row : attemptRepository.findCountedGradesBetween(quizIds, studentIds,
                    period.from().atStartOfDay(SCHOOL_ZONE).toInstant(),
                    period.to().plusDays(1).atStartOfDay(SCHOOL_ZONE).toInstant())) {
                scores.computeIfAbsent(row.getQuizId(), id -> new HashMap<>()).put(row.getStudentId(), row.getScore());
                note(earned, row.getQuizId(), row.getStudentId(), row.getCorrected());
                LocalDate day = row.getSubmittedAt().atZone(SCHOOL_ZONE).toLocalDate();
                newest.merge(row.getQuizId(), day, (a, b) -> a.isAfter(b) ? a : b);
            }
        }

        // Only tests somebody was graded at, and worth something: a test worth no points has no grade.
        List<TestColumn> tests = quizzes.stream()
                .filter(quiz -> scores.containsKey(quiz.getId()) && maxScores.getOrDefault(quiz.getId(), 0L) > 0)
                .map(quiz -> new TestColumn(quiz.getId(), quiz.getTitle(), maxScores.get(quiz.getId()),
                        newest.get(quiz.getId())))
                .toList();
        return new Gradebook(schoolClass.getName(), tests, rows(students, tests, scores, earned));
    }

    private static void note(Map<Long, Map<Long, Integer>> earned, Long quizId, Long studentId, Integer points) {
        if (points != null && points > 0) {
            earned.computeIfAbsent(quizId, id -> new HashMap<>()).put(studentId, points);
        }
    }

    private static List<StudentRow> rows(List<User> students, List<TestColumn> tests,
                                         Map<Long, Map<Long, Integer>> scores,
                                         Map<Long, Map<Long, Integer>> earned) {
        return students.stream().map(student -> {
            List<BigDecimal> grades = new ArrayList<>();
            List<BigDecimal> corrected = new ArrayList<>();
            for (TestColumn test : tests) {
                Integer score = scores.get(test.quizId()).get(student.getId());
                grades.add(score == null ? null : grade(score, test.maxScore()));
                Integer more = earned.getOrDefault(test.quizId(), Map.of()).get(student.getId());
                corrected.add(score == null || more == null ? null : grade(score + more, test.maxScore()));
            }
            return new StudentRow(student.getId(), student.getFullName(), grades, corrected);
        }).toList();
    }

    /** The school's days: a paper handed in at 23:30 in Bucharest belongs to that day, not the next (UTC). */
    public static final ZoneId SCHOOL_ZONE = ZoneId.of("Europe/Bucharest");

    /** A student's average over the tests they have a grade at (two decimals, half up); null = none. */
    public static BigDecimal studentAverage(StudentRow row) {
        return average(row.grades());
    }

    /** A test's average over the students who have a grade at it; null = none. */
    public static BigDecimal testAverage(Gradebook book, int column) {
        return average(book.students().stream().map(s -> s.grades().get(column)).toList());
    }

    private static BigDecimal average(List<BigDecimal> grades) {
        List<BigDecimal> given = grades.stream().filter(java.util.Objects::nonNull).toList();
        if (given.isEmpty()) {
            return null;
        }
        return given.stream().reduce(BigDecimal.ZERO, BigDecimal::add)
                .divide(BigDecimal.valueOf(given.size()), 2, RoundingMode.HALF_UP);
    }

    /** The 1-10 grade of the app: 1 + 9 x the share of points, to two decimals (lib/grades.ts shows the same). */
    static BigDecimal grade(int score, long maxScore) {
        return BigDecimal.valueOf(Math.round((1 + 9.0 * score / maxScore) * 100), 2);
    }

    /** The file: a header line, then a line per student. Grades with a decimal comma, as a Romanian Excel reads them. */
    public static String toCsv(Gradebook book) {
        StringBuilder csv = new StringBuilder(Csv.BOM);
        List<String> header = new ArrayList<>();
        header.add("Elev");
        book.tests().forEach(test -> header.add(Csv.text(test.title())));
        csv.append(Csv.line(header));
        for (StudentRow student : book.students()) {
            List<String> cells = new ArrayList<>();
            cells.add(Csv.text(student.fullName()));
            student.grades().forEach(grade -> cells.add(grade == null ? "" : formatGrade(grade)));
            csv.append(Csv.line(cells));
        }
        return csv.toString();
    }

    /** "10" for a whole grade, otherwise two decimals with a comma: "5,50", "7,55" - what the screens show. */
    static String formatGrade(BigDecimal grade) {
        BigDecimal scaled = grade.setScale(2, RoundingMode.HALF_UP);
        return scaled.stripTrailingZeros().scale() <= 0
                ? scaled.toBigInteger().toString()
                : scaled.toPlainString().replace('.', ',');
    }
}
