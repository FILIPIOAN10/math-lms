package ro.mathlms.reports;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.content.SchoolClass;
import ro.mathlms.gradebook.ClassGradebookService;
import ro.mathlms.gradebook.ClassGradebookService.Gradebook;
import ro.mathlms.gradebook.ClassGradebookService.Period;
import ro.mathlms.gradebook.ClassGradebookService.StudentRow;
import ro.mathlms.mastery.EnMasteryService;
import ro.mathlms.mastery.EnMasteryService.EnChapterMasteryDto;
import ro.mathlms.mastery.EnPrediction;
import ro.mathlms.mastery.EnPredictionService;
import ro.mathlms.reports.ProgressReportDtos.Activity;
import ro.mathlms.reports.ProgressReportDtos.ChapterRow;
import ro.mathlms.reports.ProgressReportDtos.Estimate;
import ro.mathlms.reports.ProgressReportDtos.EstimatePoint;
import ro.mathlms.reports.ProgressReportDtos.GradeRow;
import ro.mathlms.reports.ProgressReportDtos.Homework;
import ro.mathlms.reports.ProgressReportDtos.ProgressReportDto;
import ro.mathlms.reports.ProgressReportDtos.SimulationRow;
import ro.mathlms.simulation.EnSimulationService;
import ro.mathlms.studyplan.EnGoalService;
import ro.mathlms.user.User;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;

import static ro.mathlms.gradebook.ClassGradebookService.SCHOOL_ZONE;

/**
 * 7.4: puts one student's report together from what the app already knows — the class gradebook for the period (the
 * student's grades and each test's class average), EN mastery and weak spots, the EN estimate against the goal, the
 * last simulation, the homework due in the period and the daily recap activity. Read-only and live: the service
 * freezes the result when it is sent.
 */
@Component
public class ProgressReportBuilder {

    /** A chapter counts as a strength from this share, once a few questions back it up. */
    static final int STRONG_PERCENT = 70;
    static final int STRONG_MIN_QUESTIONS = 3;

    /** "A2" before "A10": the letter (area), then the chapter number. */
    static final Comparator<ChapterRow> BY_CODE = Comparator.comparing((ChapterRow c) -> c.code().replaceAll("\\d", ""))
            .thenComparingInt(c -> {
                String digits = c.code().replaceAll("\\D", "");
                return digits.isEmpty() ? 0 : Integer.parseInt(digits);
            });

    private final ClassGradebookService gradebook;
    private final EnMasteryService mastery;
    private final EnPredictionService prediction;
    private final EnGoalService goals;
    private final NamedParameterJdbcTemplate jdbc;
    private final Clock clock;

    public ProgressReportBuilder(ClassGradebookService gradebook, EnMasteryService mastery,
                                 EnPredictionService prediction, EnGoalService goals, NamedParameterJdbcTemplate jdbc,
                                 Clock clock) {
        this.gradebook = gradebook;
        this.mastery = mastery;
        this.prediction = prediction;
        this.goals = goals;
        this.jdbc = jdbc;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public ProgressReportDto build(User student, SchoolClass schoolClass, LocalDate from, LocalDate to,
                                   String teacherName, String comment, Instant sharedAt) {
        Gradebook book = gradebook.forClass(schoolClass.getId(), Period.of(from, to));
        List<GradeRow> grades = new ArrayList<>();
        BigDecimal average = null;
        StudentRow mine = book.students().stream().filter(r -> Objects.equals(r.studentId(), student.getId()))
                .findFirst().orElse(null);
        if (mine != null) {
            for (int i = 0; i < book.tests().size(); i++) {
                BigDecimal grade = mine.grades().get(i);
                if (grade != null) {
                    grades.add(new GradeRow(book.tests().get(i).title(), book.tests().get(i).date(), grade,
                            ClassGradebookService.testAverage(book, i)));
                }
            }
            average = ClassGradebookService.studentAverage(mine);
        }
        BigDecimal classAverage = mean(book.students().stream().map(ClassGradebookService::studentAverage).toList());

        List<EnChapterMasteryDto> chapters = mastery.forStudent(student);
        List<ChapterRow> chapterRows = chapters.stream().filter(c -> c.percent() != null)
                .map(c -> new ChapterRow(c.code(), c.title(), c.percent(), c.questions()))
                .sorted(BY_CODE).toList();
        List<String> strengths = chapterRows.stream()
                .filter(c -> c.percent() >= STRONG_PERCENT && c.questions() >= STRONG_MIN_QUESTIONS)
                .sorted(Comparator.comparingInt(ChapterRow::percent).reversed())
                .limit(3).map(c -> c.code() + " " + c.title() + " (" + c.percent() + "%)").toList();
        List<String> toWork = mastery.weakSpots(student).stream().limit(3)
                .map(w -> w.code() + " " + w.title() + " (" + w.percent() + "%)").toList();

        return new ProgressReportDto(student.getId(), student.getFullName(), schoolClass.getId(), schoolClass.getName(),
                teacherName, from, to, grades, average, classAverage, chapterRows, estimate(student, from, to),
                lastSimulation(student, from, to), homework(student, schoolClass.getId(), from, to),
                activity(student, from, to), strengths, toWork, comment, sharedAt, null);
    }

    private Estimate estimate(User student, LocalDate from, LocalDate to) {
        EnPrediction now = prediction.predict(student);
        Double target = goals.goal(student.getId()).map(EnGoalService.Goal::target).orElse(null);
        List<EstimatePoint> history = goals.history(student.getId()).stream()
                .filter(s -> !s.day().isBefore(from) && !s.day().isAfter(to))
                .map(s -> new EstimatePoint(s.day(), s.grade())).toList();
        return new Estimate(now.available() ? now.grade() : null, now.available() ? now.low() : null,
                now.available() ? now.high() : null, target, history);
    }

    private SimulationRow lastSimulation(User student, LocalDate from, LocalDate to) {
        List<SimulationRow> rows = jdbc.query("""
                select a.submitted_at, a.score,
                       (select coalesce(sum(i.points), 0) from quiz_items i where i.quiz_id = a.quiz_id and i.deleted_at is null) as max_score
                  from quiz_attempts a
                 where a.student_id = :student and a.simulation and a.status = 'GRADED' and a.score is not null
                   and a.submitted_at >= :from and a.submitted_at < :to
                 order by a.submitted_at desc limit 1
                """, range(student, from, to), (rs, n) -> new SimulationRow(
                rs.getTimestamp("submitted_at").toInstant().atZone(SCHOOL_ZONE).toLocalDate(),
                EnSimulationService.grade(rs.getInt("score"), rs.getInt("max_score"))));
        return rows.isEmpty() ? null : rows.getFirst();
    }

    private Homework homework(User student, Long classId, LocalDate from, LocalDate to) {
        MapSqlParameterSource params = range(student, from, to).addValue("classId", classId);
        Instant now = clock.instant();
        int[] counts = new int[3]; // on time, late, missing
        jdbc.query("""
                select coalesce(o.due_at, a.due_at) as due,
                       (select min(t.submitted_at) from quiz_attempts t
                         where t.quiz_id = a.quiz_id and t.student_id = :student and t.mode = 'TEST'
                           and t.submitted_at is not null
                           -- a paper started before the homework was given is not its hand-in (Assignment.opensAt)
                           and t.started_at >= coalesce(a.available_from, a.created_at)) as handed_in
                  from assignments a
                  left join assignment_overrides o on o.assignment_id = a.id and o.student_id = :student
                 -- the student's own deadline decides the month, as it decides on time or late
                 where a.school_class_id = :classId
                   and coalesce(o.due_at, a.due_at) >= :from and coalesce(o.due_at, a.due_at) < :to
                   and (not a.catch_up or exists (select 1 from assignment_students x
                                                   where x.assignment_id = a.id and x.student_id = :student))
                   and not coalesce(o.excused, false)
                """, params, rs -> {
            Instant due = rs.getTimestamp("due").toInstant();
            Timestamp handedIn = rs.getTimestamp("handed_in");
            if (handedIn != null && !handedIn.toInstant().isAfter(due)) {
                counts[0]++;
            } else if (handedIn != null) {
                counts[1]++;
            } else if (due.isBefore(now)) {
                counts[2]++;
            }
        });
        return new Homework(counts[0] + counts[1] + counts[2], counts[0], counts[1], counts[2]);
    }

    private Activity activity(User student, LocalDate from, LocalDate to) {
        List<LocalDate> days = jdbc.query("""
                select distinct cast(r.answered_at at time zone 'Europe/Bucharest' as date) as day
                  from review_answers r
                 where r.student_id = :student and r.answered_at >= :from and r.answered_at < :to
                 order by day
                """, range(student, from, to), (rs, n) -> rs.getObject("day", LocalDate.class));
        return new Activity(days.size(), longestStreak(days));
    }

    /** The longest run of consecutive days in {@code sortedDays}. */
    static int longestStreak(List<LocalDate> sortedDays) {
        int best = 0;
        int run = 0;
        LocalDate previous = null;
        for (LocalDate day : sortedDays) {
            run = previous != null && day.equals(previous.plusDays(1)) ? run + 1 : 1;
            best = Math.max(best, run);
            previous = day;
        }
        return best;
    }

    private static MapSqlParameterSource range(User student, LocalDate from, LocalDate to) {
        return new MapSqlParameterSource("student", student.getId())
                .addValue("from", Timestamp.from(from.atStartOfDay(SCHOOL_ZONE).toInstant()))
                .addValue("to", Timestamp.from(to.plusDays(1).atStartOfDay(SCHOOL_ZONE).toInstant()));
    }

    private static BigDecimal mean(List<BigDecimal> values) {
        List<BigDecimal> given = values.stream().filter(Objects::nonNull).toList();
        if (given.isEmpty()) {
            return null;
        }
        return given.stream().reduce(BigDecimal.ZERO, BigDecimal::add)
                .divide(BigDecimal.valueOf(given.size()), 2, RoundingMode.HALF_UP);
    }
}
