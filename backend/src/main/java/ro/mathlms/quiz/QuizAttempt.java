package ro.mathlms.quiz;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.DynamicUpdate;
import ro.mathlms.user.ExtraTime;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;

import java.time.Duration;
import java.time.Instant;
import java.util.Objects;

/**
 * One student's sitting of a {@link Quiz}. Created {@link QuizAttemptStatus#IN_PROGRESS} when the
 * student starts; {@link #submit()} freezes the answers for grading; {@link #markGraded(int)} records
 * the final total once every {@link ItemResponse} has a score. Only a {@link Role#STUDENT} can attempt.
 *
 * <p>Student and teacher change the same row: load it with {@link QuizAttemptRepository#findByIdForUpdate} to change it.
 * {@link DynamicUpdate} is the second guard: only the changed columns are written, never an old copy of the others.
 */
@Entity
@DynamicUpdate
@Table(name = "quiz_attempts")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class QuizAttempt {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "quiz_id", nullable = false)
    private Quiz quiz;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "student_id", nullable = false)
    private User student;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private QuizAttemptStatus status = QuizAttemptStatus.IN_PROGRESS;

    @Column(name = "started_at", nullable = false)
    private Instant startedAt;

    @Column(name = "submitted_at")
    private Instant submittedAt;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private AttemptMode mode = AttemptMode.TEST;

    /**
     * When time runs out, snapshotted from the quiz's limit at start; {@code null} = untimed. The server —
     * never the browser's clock — decides whether an attempt is still open.
     */
    @Column(name = "deadline_at")
    private Instant deadlineAt;

    /** Total awarded points across all items; null until {@link QuizAttemptStatus#GRADED}. */
    @Column
    private Integer score;

    /** The teacher's comment on the whole paper; null = none. */
    @Column(name = "teacher_comment", length = TeacherComment.MAX_LENGTH)
    private String teacherComment;

    /** S3: when the student first opened this graded test's result; null on a GRADED test = "Nou". */
    @Column(name = "result_seen_at")
    private Instant resultSeenAt;

    /** V135: when the parent pressed „Am văzut” on this grade; null = not yet (again after the grade was corrected). */
    @Column(name = "parent_seen_at")
    private Instant parentSeenAt;

    /** The quiz's shuffle switches as they were when the attempt started (V65); see {@link AttemptOrder}. */
    @Column(name = "shuffle_items", nullable = false)
    private boolean shuffleItems;

    /** 3.4 (V91): how often the student left the running test; counted only when the quiz tracks it. */
    @Column(name = "focus_lost_count", nullable = false)
    private int focusLostCount;

    @Column(name = "shuffle_options", nullable = false)
    private boolean shuffleOptions;

    /** 6.3 (V101): an EN simulation generated for this student, and the seed that picked its questions. */
    @Column(name = "simulation", nullable = false)
    private boolean simulation;

    @Column(name = "simulation_seed")
    private Long simulationSeed;

    /** SUBIECTUL III was graded by the student against the barem (counts less than a teacher's grade). */
    @Column(name = "simulation_self_graded", nullable = false)
    private boolean simulationSelfGraded;

    /** 7.3 (V103): written on a printed sheet — which printing and variant; null for a test taken in the app. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "paper_print_id")
    private ro.mathlms.paper.PaperPrint paperPrint;

    @Column(name = "paper_variant", length = 1)
    private String paperVariant;

    /**
     * 7.3: the attempt behind a printed sheet. Untimed by the test's clock: the student (or the teacher scanning for
     * them) has until {@code uploadUntil} to photograph the pages; answers come as photos, grile as ticked letters.
     */
    public static QuizAttempt onPaper(Quiz quiz, User student, Instant now, ro.mathlms.paper.PaperPrint print,
                                      String variant, Instant uploadUntil) {
        QuizAttempt attempt = new QuizAttempt(quiz, student, now, AttemptMode.TEST);
        attempt.paperPrint = Objects.requireNonNull(print, "print");
        attempt.paperVariant = Objects.requireNonNull(variant, "variant");
        attempt.deadlineAt = uploadUntil;
        // The sheet's order is the printing's, never this attempt's own shuffle.
        attempt.shuffleItems = false;
        attempt.shuffleOptions = false;
        return attempt;
    }

    public boolean isOnPaper() {
        return paperPrint != null;
    }

    public void markSimulation(long seed) {
        this.simulation = true;
        this.simulationSeed = seed;
    }

    public void markSelfGraded() {
        this.simulationSelfGraded = true;
    }

    public QuizAttempt(Quiz quiz, User student) {
        this(quiz, student, Instant.now());
    }

    /** {@code startedAt} comes from the caller's clock, so the service and its tests share one notion of "now". */
    public QuizAttempt(Quiz quiz, User student, Instant startedAt) {
        this(quiz, student, startedAt, AttemptMode.TEST);
    }

    public QuizAttempt(Quiz quiz, User student, Instant startedAt, AttemptMode mode) {
        this.mode = Objects.requireNonNull(mode, "mode");
        this.quiz = Objects.requireNonNull(quiz, "quiz");
        Objects.requireNonNull(student, "student");
        if (student.getRole() != Role.STUDENT) {
            throw new IllegalStateException(
                    "Only a STUDENT can attempt a quiz, was " + student.getRole());
        }
        this.student = student;
        this.startedAt = Objects.requireNonNull(startedAt, "startedAt");
        this.shuffleItems = quiz.isShuffleItems();
        this.shuffleOptions = quiz.isShuffleOptions();
        if (mode == AttemptMode.TEST && quiz.getTimeLimitMinutes() != null) { // a practice never has a clock
            // The student's own extra time (CES) is added here, once: everything after reads this deadline.
            this.deadlineAt = startedAt.plus(Duration.ofMinutes(
                    ExtraTime.minutesFor(quiz.getTimeLimitMinutes(), student.getExtraTimePercent())));
        }
    }

    /** True once {@code now} is past the deadline plus {@code grace} (network latency); never for an untimed attempt. */
    public boolean isOverdue(Instant now, Duration grace) {
        return deadlineAt != null && now.isAfter(deadlineAt.plus(grace));
    }

    public int getFocusLostCount() {
        return focusLostCount;
    }

    public int loseFocus() {
        return ++focusLostCount;
    }

    /** Hands the attempt in for grading. Only valid while still in progress. */
    public void submit() {
        submit(Instant.now());
    }

    /** The same for answers given earlier: those of a live session, written down once it ends. */
    public void submit(Instant at) {
        if (status != QuizAttemptStatus.IN_PROGRESS) {
            throw new IllegalStateException("Only an in-progress attempt can be submitted, was " + status);
        }
        this.status = QuizAttemptStatus.SUBMITTED;
        this.submittedAt = Objects.requireNonNull(at, "at");
    }

    /** Ends a practice session: GRADED (nothing awaits a teacher) but with no score - practice is never marked. */
    public void completePractice() {
        if (mode != AttemptMode.PRACTICE) {
            throw new IllegalStateException("Only a practice attempt can be completed without a score");
        }
        if (status != QuizAttemptStatus.SUBMITTED) {
            throw new IllegalStateException("Only a submitted attempt can be completed, was " + status);
        }
        this.status = QuizAttemptStatus.GRADED;
    }

    /**
     * The teacher's comment on the whole paper. Only a handed-in graded TEST has one - while the student is still
     * writing there is nothing to comment on, and a practice is never seen by the teacher. A blank comment clears it.
     */
    public void commentOverall(String comment) {
        if (mode != AttemptMode.TEST) {
            throw new IllegalStateException("A practice session takes no teacher comment");
        }
        if (status == QuizAttemptStatus.IN_PROGRESS) {
            throw new IllegalStateException("Only a handed-in attempt can be commented on");
        }
        String normalized = TeacherComment.normalize(comment);
        if (normalized != null && !normalized.equals(teacherComment)) {
            this.resultSeenAt = null; // a new word from the teacher on a graded paper is news again
        }
        this.teacherComment = normalized;
    }

    /** S3: a graded test whose result (or latest teacher comment) the student has not opened yet. */
    public boolean hasUnseenResult() {
        return mode == AttemptMode.TEST && status == QuizAttemptStatus.GRADED && resultSeenAt == null;
    }

    /** The student opened the result. Only a graded test's result counts: one still waiting stays "Nou" once graded. */
    public void markResultSeen(Instant at) {
        if (hasUnseenResult()) {
            this.resultSeenAt = at;
        }
    }

    /** The parent confirms they saw the final grade; pressed again, the first time stays. */
    public void confirmSeenByParent(Instant at) {
        if (mode != AttemptMode.TEST || status != QuizAttemptStatus.GRADED) {
            throw new IllegalStateException("Only a graded test can be confirmed, was " + mode + " " + status);
        }
        if (parentSeenAt == null) {
            this.parentSeenAt = Objects.requireNonNull(at, "at");
        }
    }

    /** Records the final total once every item is scored. Only valid after submission. */
    public void markGraded(int score) {
        if (status != QuizAttemptStatus.SUBMITTED) {
            throw new IllegalStateException("Only a submitted attempt can be graded, was " + status);
        }
        if (score < 0) {
            throw new IllegalArgumentException("score must not be negative");
        }
        this.score = score;
        this.status = QuizAttemptStatus.GRADED;
    }

    /** The answer key was wrong, so a final grade moves after the fact; a grade that moved is news again. */
    public void correctScore(int score) {
        if (mode != AttemptMode.TEST || status != QuizAttemptStatus.GRADED) {
            throw new IllegalStateException("Only a graded test has a score to correct, was " + mode + " " + status);
        }
        if (score < 0) {
            throw new IllegalArgumentException("score must not be negative");
        }
        this.score = score;
        this.resultSeenAt = null;
        this.parentSeenAt = null;
    }

    /**
     * The teacher takes a final grade back to correct it: the paper waits for them again, the student has no grade until
     * it is finalised again, and that corrected grade is "Nou". The answers and their points stay as they are.
     */
    public void reopenGrading() {
        if (mode != AttemptMode.TEST || status != QuizAttemptStatus.GRADED) {
            throw new IllegalStateException("Only a graded test can be reopened, was " + mode + " " + status);
        }
        this.score = null;
        this.status = QuizAttemptStatus.SUBMITTED;
        this.resultSeenAt = null;
        this.parentSeenAt = null;
    }
}
