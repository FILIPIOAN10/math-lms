package ro.mathlms.assignment;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import ro.mathlms.assignment.AssignmentProgress.State;

import java.time.Instant;
import java.util.List;

/** Request and response shapes of the homework API. */
public final class AssignmentDtos {

    private AssignmentDtos() {
    }

    /** {@code availableFrom}, in every create request: the scheduled release, null/absent = visible now. */
    public record AssignmentRequest(@NotNull Long quizId, @NotNull Long schoolClassId, @NotNull Instant dueAt,
                                    Instant availableFrom) {
    }

    public record RescheduleRequest(@NotNull Instant dueAt) {
    }

    /** Moves a scheduled homework's release; null = give it to the students now. */
    public record ReleaseRequest(Instant availableFrom) {
    }

    /** One quiz given to several classes at once, each with the same deadline. */
    public record MultiClassAssignmentRequest(@NotNull Long quizId, @NotEmpty List<@NotNull Long> schoolClassIds,
                                              @NotNull Instant dueAt, Instant availableFrom) {
    }

    /** Catch-up homework: one quiz for some students of one class (e.g. the ones weak on a chapter). */
    public record StudentsAssignmentRequest(@NotNull Long quizId, @NotNull Long schoolClassId,
                                            @NotEmpty List<@NotNull Long> studentIds, @NotNull Instant dueAt,
                                            Instant availableFrom) {
    }

    /**
     * One student's exception to a homework: their own deadline (null = the class one) and/or excused. Neither clears
     * the exception.
     */
    public record OverrideRequest(Instant dueAt, boolean excused) {
    }

    /**
     * T3: the class and deadline of the homework given together with publishing (the quiz is in the path).
     * {@code earlierItemIds}: questions of older tests to ask again at its end, null/absent = none.
     */
    public record PublishAndAssignRequest(@NotNull Long schoolClassId, @NotNull Instant dueAt, Instant availableFrom,
                                          @Size(max = 5) List<@NotNull Long> earlierItemIds) {
    }

    /**
     * What a homework for one class can bring back from its older tests, best first; empty = nothing old enough, or a
     * test that takes no more questions. {@code timed}: the test has a time limit, so more questions leave less for each.
     */
    public record EarlierQuestionsDto(boolean timed, List<EarlierQuestionDto> questions) {
    }

    /** One of them: what it is about, when the class had it last and how many of those who handed it in knew it. */
    public record EarlierQuestionDto(Long itemId, String statement, String image, String chapter, Instant metAt,
                                     int knew, int students) {
    }

    /** One assignment as the teacher's list shows it, with how the class is doing. */
    public record AssignmentSummaryDto(
            Long id,
            Long quizId,
            String quizTitle,
            Long schoolClassId,
            String schoolClassName,
            Instant dueAt,
            boolean overdue,
            int enrolled,
            int done,        // handed in, on time or late
            int late,        // of those, handed in after the deadline
            int inProgress,
            int notStarted,
            int excused,     // left out of every count above: the homework does not count for them
            int forStudents, // catch-up homework: how many students it was given to; 0 = the whole class
            Instant availableFrom, // scheduled and still hidden from its students until then; null = visible
            Instant manualReminderAt // the teacher's last "Trimite reminder"; null = never (the next waits 12 h)
    ) {
    }

    /** One student's row in the teacher's per-assignment status. */
    public record StudentStatusDto(
            Long studentId,
            String fullName,
            State state,
            Instant submittedAt,
            boolean late,
            Integer score,
            Long attemptId,
            Instant ownDueAt, // the student's own deadline; null = the class one
            boolean excused
    ) {
    }

    /** One assignment as a student sees it. */
    public record StudentAssignmentDto(
            Long assignmentId,
            Long quizId,
            String quizTitle,
            String schoolClassName,
            Instant dueAt,    // the student's own deadline when the teacher gave them one, else the class one
            State state,
            boolean late,     // handed in after the deadline
            boolean overdue,  // deadline passed and not handed in yet
            Long attemptId,   // the open attempt to continue, or the handed-in one whose result to read
            Integer timeLimitMinutes,
            boolean excused,  // the homework does not count for this student (only the teacher's view lists it)
            Instant availableFrom // not released yet (only the teacher's view lists it); null = visible
    ) {
    }
}
