package ro.mathlms.reports;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/** 7.4: the one-page report for the parents' meeting, and the shapes around it. Stored as JSON once sent. */
public final class ProgressReportDtos {

    private ProgressReportDtos() {
    }

    /**
     * The whole report. Grades are compared with the class average only (no other names); the chapters, the EN
     * estimate and the strengths are as of the day it was made; homework and recap activity are counted in the period.
     */
    public record ProgressReportDto(Long studentId, String studentName, Long classId, String className,
                                    String teacherName, LocalDate from, LocalDate to, List<GradeRow> grades,
                                    BigDecimal average, BigDecimal classAverage, List<ChapterRow> chapters,
                                    Estimate estimate, SimulationRow lastSimulation, Homework homework,
                                    Activity activity, List<String> strengths, List<String> toWork,
                                    String teacherComment, Instant sharedAt, Instant parentSeenAt) {

        /** The sent copy with when the parent confirmed it, which is not part of what was frozen. */
        ProgressReportDto withParentSeenAt(Instant seenAt) {
            return new ProgressReportDto(studentId, studentName, classId, className, teacherName, from, to, grades, average,
                    classAverage, chapters, estimate, lastSimulation, homework, activity, strengths, toWork, teacherComment,
                    sharedAt, seenAt);
        }
    }

    public record GradeRow(String title, LocalDate date, BigDecimal grade, BigDecimal classAverage) {
    }

    public record ChapterRow(String code, String title, int percent, int questions) {
    }

    /** The EN estimate now (null grade = not enough answers yet), the student's goal and the estimates over the period. */
    public record Estimate(Double grade, Double low, Double high, Double target, List<EstimatePoint> history) {
    }

    public record EstimatePoint(LocalDate day, double grade) {
    }

    public record SimulationRow(LocalDate date, double grade) {
    }

    /** Homework due in the period: handed in on time, late, not at all (still open ones are not counted). */
    public record Homework(int total, int onTime, int late, int missing) {
    }

    /** Daily recap in the period: days with at least one answer, and the longest run of such days. */
    public record Activity(int activeDays, int longestStreak) {
    }

    /** One student in the teacher's list: the saved comment, whether (when) it was sent and the parent confirmed it. */
    public record ReportRowDto(Long studentId, String name, Long reportId, String comment, Instant sharedAt,
                               Instant parentSeenAt) {
    }

    public record CommentRequest(@NotNull Long studentId, @NotNull Long classId, @NotNull LocalDate from,
                                 @NotNull LocalDate to, @Size(max = 2000) String comment) {
    }

    public record ShareRequest(@NotNull LocalDate from, @NotNull LocalDate to) {
    }

    public record SharedDto(int sent) {
    }

    /** A sent report in the parent's list. */
    public record SentReportDto(Long id, String className, LocalDate from, LocalDate to, Instant sharedAt) {
    }
}
