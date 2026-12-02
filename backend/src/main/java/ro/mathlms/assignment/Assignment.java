package ro.mathlms.assignment;

import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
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
import org.hibernate.annotations.BatchSize;
import ro.mathlms.content.SchoolClass;
import ro.mathlms.quiz.Quiz;

import java.time.Instant;
import java.util.Collection;
import java.util.HashSet;
import java.util.Objects;
import java.util.Set;

/**
 * Homework: an existing {@link Quiz} assigned to one {@link SchoolClass} (or to some of its students: catch-up
 * homework) with a due date. The deadline is soft - a
 * student can still hand in after it, and the hand-in is flagged late. Progress is not stored here; it is derived from
 * the student's graded-test attempts (see {@link AssignmentProgress}).
 */
@Entity
@Table(name = "assignments")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Assignment {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "quiz_id", nullable = false)
    private Quiz quiz;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "school_class_id", nullable = false)
    private SchoolClass schoolClass;

    @Column(name = "due_at", nullable = false)
    private Instant dueAt;

    /** Only attempts started at or after this moment count towards the assignment. */
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    /** When the "due soon" reminder was queued; null until then. Makes the reminder a once-only event. */
    @Column(name = "reminder_sent_at")
    private Instant reminderSentAt;

    /** When the teacher last pressed "Trimite reminder" (V80); null = never. The next one waits 12 hours. */
    @Column(name = "manual_reminder_at")
    private Instant manualReminderAt;

    /**
     * Catch-up homework: the only students of the class it is for. Empty = the whole class. Batch-loaded, so a list of
     * homework does not load each one's students with a query of its own.
     */
    @ElementCollection(fetch = FetchType.LAZY)
    @CollectionTable(name = "assignment_students", joinColumns = @JoinColumn(name = "assignment_id"))
    @Column(name = "student_id", nullable = false)
    @BatchSize(size = 50)
    private Set<Long> studentIds = new HashSet<>();

    /**
     * Given to some students only. Unlike whole-class homework, a catch-up one may re-give a test the class already had
     * (the database keeps one whole-class homework per quiz and class, catch-up ones aside).
     */
    @Column(name = "catch_up", nullable = false)
    private boolean catchUp;

    /**
     * Scheduled release (Google Classroom "Programează", Canvas "Available from"): before this moment the homework is
     * hidden from its students. Null = open since it was created.
     */
    @Column(name = "available_from")
    private Instant availableFrom;

    /**
     * The test was published for this homework ("Publică și dă ca temă" on a draft), so until the release no student
     * sees the test either - not only this class (V66). Never set for a test students could already see.
     */
    @Column(name = "hides_quiz", nullable = false)
    private boolean hidesQuiz;

    /** When its "Temă nouă" bell rang (V87); null = not yet (scheduled for later, rung by AssignmentReleaseJob). */
    @Column(name = "announced_at")
    private Instant announcedAt;

    public Assignment(Quiz quiz, SchoolClass schoolClass, Instant dueAt, Instant createdAt) {
        this.quiz = Objects.requireNonNull(quiz, "quiz");
        this.schoolClass = Objects.requireNonNull(schoolClass, "schoolClass");
        this.dueAt = Objects.requireNonNull(dueAt, "dueAt");
        this.createdAt = Objects.requireNonNull(createdAt, "createdAt");
    }

    /**
     * Schedules the release ({@code null} = open now, which also stops hiding the test). Must come before the deadline;
     * whether it lies in the future is the service's check (it has the clock).
     */
    public void scheduleRelease(Instant availableFrom) {
        if (availableFrom != null && !availableFrom.isBefore(dueAt)) {
            throw new IllegalArgumentException("availableFrom must be before dueAt");
        }
        this.availableFrom = availableFrom;
        if (availableFrom == null) {
            this.hidesQuiz = false;
        }
    }

    /** The test was published for this homework: hide it from every student until the release. Needs a release. */
    public void hideQuizUntilRelease() {
        if (availableFrom == null) {
            throw new IllegalStateException("only a homework scheduled for later can hide its test");
        }
        this.hidesQuiz = true;
    }

    /** When the homework opened, or opens: the scheduled release, else when it was given. Attempts count from here. */
    public Instant opensAt() {
        return availableFrom != null ? availableFrom : createdAt;
    }

    /** Whether its students may see it yet. */
    public boolean isOpen(Instant now) {
        return !opensAt().isAfter(now);
    }

    /** A moved deadline also re-arms the reminder: students get a fresh "due soon" for the new date. */
    public void reschedule(Instant newDueAt) {
        this.dueAt = Objects.requireNonNull(newDueAt, "dueAt");
        this.reminderSentAt = null;
    }

    public void markReminderSent(Instant when) {
        this.reminderSentAt = Objects.requireNonNull(when, "when");
    }

    public void markAnnounced(Instant when) {
        this.announcedAt = Objects.requireNonNull(when, "when");
    }

    public void markManualReminderSent(Instant when) {
        this.manualReminderAt = Objects.requireNonNull(when, "when");
    }

    /** Gives the homework to these students of its class only (none = back to the whole class). */
    public void restrictTo(Collection<Long> students) {
        studentIds.clear();
        studentIds.addAll(Objects.requireNonNull(students, "students"));
        catchUp = !studentIds.isEmpty();
    }

    public Set<Long> getStudentIds() {
        return Set.copyOf(studentIds);
    }

    public boolean isForWholeClass() {
        return studentIds.isEmpty();
    }

    /** Whether the homework is for this student of its class: everyone in it, or one of the chosen few. */
    public boolean isFor(Long studentId) {
        return studentIds.isEmpty() || studentIds.contains(studentId);
    }

    public boolean isOverdue(Instant now) {
        return now.isAfter(dueAt);
    }
}
