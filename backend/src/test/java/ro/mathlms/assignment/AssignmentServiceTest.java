package ro.mathlms.assignment;

import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.test.util.ReflectionTestUtils;
import ro.mathlms.assignment.AssignmentDtos.AssignmentSummaryDto;
import ro.mathlms.assignment.AssignmentDtos.StudentAssignmentDto;
import ro.mathlms.assignment.AssignmentDtos.StudentStatusDto;
import ro.mathlms.assignment.AssignmentProgress.State;
import ro.mathlms.audit.AuditAction;
import ro.mathlms.audit.AuditEvent;
import ro.mathlms.audit.AuditLog;
import ro.mathlms.content.Enrollment;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.content.SchoolClass;
import ro.mathlms.content.SchoolClassRepository;
import ro.mathlms.outbox.OutboxEventPublisher;
import ro.mathlms.outbox.OutboxEventTypes;
import ro.mathlms.quiz.AttemptMode;
import ro.mathlms.quiz.Quiz;
import ro.mathlms.quiz.QuizAttempt;
import ro.mathlms.quiz.QuizAttemptRepository;
import ro.mathlms.quiz.QuizNotFoundException;
import ro.mathlms.quiz.QuizRepository;
import ro.mathlms.user.ConsentPolicy;
import ro.mathlms.user.ConsentState;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Set;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import ro.mathlms.notification.NotificationService;
import ro.mathlms.notification.NotificationType;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class AssignmentServiceTest {

    /** A clock the test moves by hand. */
    private static final class SettableClock extends Clock {
        Instant now = Instant.parse("2026-10-05T10:00:00Z");

        @Override public ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(ZoneId zone) { return this; }
        @Override public Instant instant() { return now; }
    }

    private final AssignmentRepository assignmentRepository = mock(AssignmentRepository.class);
    private final AssignmentOverrideRepository overrideRepository = mock(AssignmentOverrideRepository.class);
    private final QuizRepository quizRepository = mock(QuizRepository.class);
    private final SchoolClassRepository schoolClassRepository = mock(SchoolClassRepository.class);
    private final EnrollmentRepository enrollmentRepository = mock(EnrollmentRepository.class);
    private final QuizAttemptRepository attemptRepository = mock(QuizAttemptRepository.class);
    private final UserRepository userRepository = mock(UserRepository.class);
    private final OutboxEventPublisher publisher = mock(OutboxEventPublisher.class);
    private final AuditLog auditLog = mock(AuditLog.class);
    private final NotificationService notifications = mock(NotificationService.class);
    private final SettableClock clock = new SettableClock();
    private final AssignmentService service = new AssignmentService(
            assignmentRepository, overrideRepository, quizRepository, schoolClassRepository, enrollmentRepository,
            attemptRepository, userRepository, publisher, auditLog, notifications, clock, 24, true, true,
            new ConsentPolicy(false));

    private final SchoolClass ninth = withId(new SchoolClass("Clasa a 9-a", null), 5L);
    private final Quiz quiz = published(withId(new Quiz("Simulare EN", null), 10L));
    private final Instant due = clock.now.plus(Duration.ofDays(3));

    private static <T> T withId(T entity, long id) {
        ReflectionTestUtils.setField(entity, "id", id);
        return entity;
    }

    private static Quiz published(Quiz quiz) {
        quiz.publish();
        return quiz;
    }

    private User student(long id, String name) {
        return withId(new User(name.toLowerCase().replace(' ', '.') + "@scoala.ro", name, Role.STUDENT), id);
    }

    private Assignment assignment(long id) {
        return withId(new Assignment(quiz, ninth, due, clock.now), id);
    }

    private void stubLookups() {
        when(quizRepository.findById(10L)).thenReturn(Optional.of(quiz));
        when(schoolClassRepository.findById(5L)).thenReturn(Optional.of(ninth));
        when(assignmentRepository.save(any(Assignment.class))).thenAnswer(i -> withId(i.getArgument(0), 1L));
    }

    // --- creating ---

    @Test
    void createsAnAssignmentStampedWithTheCurrentTime() {
        stubLookups();

        Assignment created = service.create(10L, 5L, due);

        assertThat(created.getQuiz()).isSameAs(quiz);
        assertThat(created.getSchoolClass()).isSameAs(ninth);
        assertThat(created.getDueAt()).isEqualTo(due);
        assertThat(created.getCreatedAt()).isEqualTo(clock.now);
    }

    @Test
    void anUnknownQuizOrClassIsNotFound() {
        when(quizRepository.findById(10L)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> service.create(10L, 5L, due)).isInstanceOf(QuizNotFoundException.class);

        when(quizRepository.findById(10L)).thenReturn(Optional.of(quiz));
        when(schoolClassRepository.findById(5L)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> service.create(10L, 5L, due)).isInstanceOf(QuizNotFoundException.class);
    }

    @Test
    void aDraftQuizCannotBeAssigned() {
        stubLookups();
        quiz.unpublish();

        assertThatThrownBy(() -> service.create(10L, 5L, due))
                .isInstanceOf(InvalidAssignmentException.class)
                .hasMessageContaining("publicat");

        verify(assignmentRepository, never()).save(any());
    }

    @Test
    void aQuizMeantForAnotherClassCannotBeAssigned() {
        stubLookups();
        quiz.assignToClass(withId(new SchoolClass("Clasa a 10-a", null), 6L));

        assertThatThrownBy(() -> service.create(10L, 5L, due))
                .isInstanceOf(InvalidAssignmentException.class)
                .hasMessageContaining("altei clase");
    }

    @Test
    void aQuizMeantForTheSameClassCanBeAssigned() {
        stubLookups();
        quiz.assignToClass(ninth);

        assertThat(service.create(10L, 5L, due)).isNotNull();
    }

    @Test
    void theDeadlineMustBeInTheFuture() {
        stubLookups();

        assertThatThrownBy(() -> service.create(10L, 5L, clock.now))
                .isInstanceOf(InvalidAssignmentException.class)
                .hasMessageContaining("viitor");
        assertThatThrownBy(() -> service.create(10L, 5L, clock.now.minusSeconds(60)))
                .isInstanceOf(InvalidAssignmentException.class);

        verify(assignmentRepository, never()).save(any());
    }

    @Test
    void theSameQuizCannotBeAssignedTwiceToOneClass() {
        stubLookups();
        when(assignmentRepository.existsByQuizIdAndSchoolClassIdAndCatchUpFalse(10L, 5L)).thenReturn(true);

        assertThatThrownBy(() -> service.create(10L, 5L, due)).isInstanceOf(AssignmentConflictException.class);

        verify(assignmentRepository, never()).save(any());
    }

    // --- changing / removing ---

    @Test
    void theDeadlineCanBeMovedToAnotherFutureMoment() {
        Assignment existing = assignment(1L);
        when(assignmentRepository.findById(1L)).thenReturn(Optional.of(existing));
        existing.markReminderSent(clock.now);

        service.reschedule(1L, due.plus(Duration.ofDays(7)));

        assertThat(existing.getDueAt()).isEqualTo(due.plus(Duration.ofDays(7)));
        assertThat(existing.getReminderSentAt()).isNull(); // a new date re-arms the reminder
    }

    @Test
    void aMovedDeadlineIsJournalledInRomaniasTime() {
        when(assignmentRepository.findById(1L)).thenReturn(Optional.of(assignment(1L)));

        service.reschedule(1L, due.plus(Duration.ofDays(7)));

        // 10:00 UTC is 13:00 in Bucharest in October (summer time)
        verify(auditLog).record(new AuditEvent(AuditAction.HOMEWORK_RESCHEDULED, 1L, "Simulare EN · Clasa a 9-a",
                "termen 08.10.2026 13:00 → 15.10.2026 13:00", null, null));
    }

    @Test
    void aDeadlineInThePastIsRejectedOnUpdateToo() {
        Assignment existing = assignment(1L);
        when(assignmentRepository.findById(1L)).thenReturn(Optional.of(existing));

        assertThatThrownBy(() -> service.reschedule(1L, clock.now.minusSeconds(1)))
                .isInstanceOf(InvalidAssignmentException.class);
        assertThat(existing.getDueAt()).isEqualTo(due);
    }

    @Test
    void anUnknownAssignmentIsNotFound() {
        when(assignmentRepository.findById(9L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.reschedule(9L, due)).isInstanceOf(AssignmentNotFoundException.class);
        assertThatThrownBy(() -> service.delete(9L)).isInstanceOf(AssignmentNotFoundException.class);
    }

    @Test
    void deletingRemovesIt() {
        Assignment existing = assignment(1L);
        when(assignmentRepository.findById(1L)).thenReturn(Optional.of(existing));

        service.delete(1L);

        verify(assignmentRepository).delete(existing);
    }

    // --- the teacher's view ---

    private QuizAttempt attemptOf(User who, long id, boolean handedIn, Instant submittedAt) {
        QuizAttempt attempt = withId(new QuizAttempt(quiz, who, clock.now.plusSeconds(30), AttemptMode.TEST), id);
        if (handedIn) {
            attempt.submit();
            ReflectionTestUtils.setField(attempt, "submittedAt", submittedAt);
        }
        return attempt;
    }

    private void stubRoster(Assignment assignment, User... students) {
        when(assignmentRepository.findByIdFetched(1L)).thenReturn(Optional.of(assignment));
        when(enrollmentRepository.findBySchoolClassIdFetchStudent(5L))
                .thenReturn(java.util.Arrays.stream(students).map(s -> new Enrollment(s, ninth)).toList());
    }

    @Test
    void theStatusListsEveryEnrolledStudentWithTheirProgress() {
        Assignment assignment = assignment(1L);
        User ana = student(1L, "Ana Pop");
        User bob = student(2L, "Bob Ionescu");
        User cris = student(3L, "Cris Rus");
        stubRoster(assignment, ana, bob, cris);
        when(attemptRepository.findForAssignment(eq(10L), any(), eq(assignment.getCreatedAt())))
                .thenReturn(List.of(
                        attemptOf(ana, 100L, true, due.minus(Duration.ofHours(2))),     // on time
                        attemptOf(bob, 101L, true, due.plus(Duration.ofHours(1)))));     // late; cris never started

        List<StudentStatusDto> status = service.status(1L);

        assertThat(status).extracting(StudentStatusDto::fullName).containsExactly("Ana Pop", "Bob Ionescu", "Cris Rus");
        assertThat(status).extracting(StudentStatusDto::state)
                .containsExactly(State.SUBMITTED, State.SUBMITTED, State.NOT_STARTED);
        assertThat(status).extracting(StudentStatusDto::late).containsExactly(false, true, false);
    }

    @Test
    void anErasedStudentIsLeftOutOfTheStatus() {
        Assignment assignment = assignment(1L);
        User ana = student(1L, "Ana Pop");
        User gone = student(2L, "Cont sters");
        ReflectionTestUtils.setField(gone, "erased", true);
        stubRoster(assignment, ana, gone);

        assertThat(service.status(1L)).extracting(StudentStatusDto::fullName).containsExactly("Ana Pop");
    }

    @Test
    void theSummaryCountsDoneLateInProgressAndNotStarted() {
        Assignment assignment = assignment(1L);
        User ana = student(1L, "Ana Pop");
        User bob = student(2L, "Bob Ionescu");
        User cris = student(3L, "Cris Rus");
        User dan = student(4L, "Dan Stan");
        when(assignmentRepository.findAllFetched()).thenReturn(List.of(assignment));
        when(enrollmentRepository.findBySchoolClassIdInFetchStudent(Set.of(5L)))
                .thenReturn(List.of(ana, bob, cris, dan).stream().map(s -> new Enrollment(s, ninth)).toList());
        when(attemptRepository.findForAssignments(eq(Set.of(10L)), any(), eq(assignment.getCreatedAt())))
                .thenReturn(List.of(
                        attemptOf(ana, 100L, true, due.minus(Duration.ofHours(2))),
                        attemptOf(bob, 101L, true, due.plus(Duration.ofHours(1))),
                        attemptOf(cris, 102L, false, null)));

        AssignmentSummaryDto summary = service.list().get(0);

        assertThat(summary.enrolled()).isEqualTo(4);
        assertThat(summary.done()).isEqualTo(2);
        assertThat(summary.late()).isEqualTo(1);
        assertThat(summary.inProgress()).isEqualTo(1);
        assertThat(summary.notStarted()).isEqualTo(1);
        assertThat(summary.overdue()).isFalse();
    }

    @Test
    void theSummaryFlagsAnAssignmentWhoseDeadlinePassed() {
        Assignment assignment = assignment(1L);
        when(assignmentRepository.findAllFetched()).thenReturn(List.of(assignment));
        when(enrollmentRepository.findBySchoolClassIdFetchStudent(5L)).thenReturn(List.of());
        clock.now = due.plusSeconds(1);

        assertThat(service.list().get(0).overdue()).isTrue();
    }

    // --- the student's view ---

    @Test
    void aStudentSeesTheirClassesAssignmentsNotDoneFirstByDeadline() {
        User ana = student(1L, "Ana Pop");
        Quiz quizB = published(withId(new Quiz("Teza", null), 11L));
        Assignment soon = withId(new Assignment(quiz, ninth, clock.now.plus(Duration.ofDays(1)), clock.now), 1L);
        Assignment later = withId(new Assignment(quizB, ninth, clock.now.plus(Duration.ofDays(5)), clock.now), 2L);
        Quiz quizC = published(withId(new Quiz("Deja facut", null), 12L));
        Assignment finished = withId(new Assignment(quizC, ninth, clock.now.plus(Duration.ofDays(2)), clock.now), 3L);
        when(userRepository.findByEmail(ana.getEmail())).thenReturn(Optional.of(ana));
        when(enrollmentRepository.findClassIdsByStudentId(1L)).thenReturn(List.of(5L));
        when(assignmentRepository.findBySchoolClassIdsFetched(List.of(5L))).thenReturn(List.of(later, finished, soon));
        QuizAttempt doneC = withId(new QuizAttempt(quizC, ana, clock.now.plusSeconds(10), AttemptMode.TEST), 200L);
        doneC.submit();
        when(attemptRepository.findByStudentIdAndQuizIdIn(eq(1L), any())).thenReturn(List.of(doneC));

        List<StudentAssignmentDto> mine = service.myAssignments(ana.getEmail());

        assertThat(mine).extracting(StudentAssignmentDto::quizTitle).containsExactly("Simulare EN", "Teza", "Deja facut");
        assertThat(mine.get(2).state()).isEqualTo(State.SUBMITTED);
        assertThat(mine.get(2).attemptId()).isEqualTo(200L);
        assertThat(mine.get(0).state()).isEqualTo(State.NOT_STARTED);
    }

    @Test
    void anOverdueAssignmentIsFlaggedUntilItIsHandedIn() {
        User ana = student(1L, "Ana Pop");
        Assignment past = withId(new Assignment(quiz, ninth, clock.now.plus(Duration.ofHours(1)), clock.now), 1L);
        when(userRepository.findByEmail(ana.getEmail())).thenReturn(Optional.of(ana));
        when(enrollmentRepository.findClassIdsByStudentId(1L)).thenReturn(List.of(5L));
        when(assignmentRepository.findBySchoolClassIdsFetched(List.of(5L))).thenReturn(List.of(past));
        when(attemptRepository.findByStudentIdAndQuizIdIn(eq(1L), any())).thenReturn(List.of());
        clock.now = clock.now.plus(Duration.ofHours(2));

        assertThat(service.myAssignments(ana.getEmail())).singleElement().satisfies(a -> {
            assertThat(a.overdue()).isTrue();
            assertThat(a.late()).isFalse();
        });
    }

    @Test
    void aStudentWithNoClassesHasNoAssignments() {
        User ana = student(1L, "Ana Pop");
        when(userRepository.findByEmail(ana.getEmail())).thenReturn(Optional.of(ana));
        when(enrollmentRepository.findClassIdsByStudentId(1L)).thenReturn(List.of());

        assertThat(service.myAssignments(ana.getEmail())).isEmpty();
        verify(assignmentRepository, never()).findBySchoolClassIdsFetched(any());
    }

    @Test
    void onlyStudentsHaveAssignments() {
        User teacher = withId(new User("prof@scoala.ro", "Profesor", Role.ADMIN), 9L);
        when(userRepository.findByEmail(teacher.getEmail())).thenReturn(Optional.of(teacher));

        assertThat(service.myAssignments(teacher.getEmail())).isEmpty();
    }

    // --- reminders ---

    @Test
    void remindersAreLookedUpFromNowUntilTheLeadTime() {
        when(assignmentRepository.findIdsDueForReminder(clock.now, clock.now.plus(Duration.ofHours(24))))
                .thenReturn(List.of(1L, 2L));

        assertThat(service.findDueForReminderIds()).containsExactly(1L, 2L);
    }

    @Test
    void aReminderIsQueuedForEachStudentWhoHasNotHandedIn() {
        Assignment assignment = withId(new Assignment(quiz, ninth, clock.now.plus(Duration.ofHours(20)), clock.now), 1L);
        User ana = student(1L, "Ana Pop");      // handed in
        User bob = student(2L, "Bob Ionescu"); // in progress
        User cris = student(3L, "Cris Rus");   // not started
        User gone = student(4L, "Cont sters");
        ReflectionTestUtils.setField(gone, "erased", true);
        when(assignmentRepository.findByIdForUpdate(1L)).thenReturn(Optional.of(assignment));
        when(assignmentRepository.findByIdFetched(1L)).thenReturn(Optional.of(assignment));
        when(enrollmentRepository.findBySchoolClassIdFetchStudent(5L))
                .thenReturn(List.of(ana, bob, cris, gone).stream().map(s -> new Enrollment(s, ninth)).toList());
        when(attemptRepository.findForAssignment(eq(10L), any(), eq(assignment.getCreatedAt())))
                .thenReturn(List.of(
                        attemptOf(ana, 100L, true, clock.now.plus(Duration.ofHours(1))),
                        attemptOf(bob, 101L, false, null)));

        service.queueReminders(1L);

        ArgumentCaptor<Object> payloads = ArgumentCaptor.forClass(Object.class);
        verify(publisher, times(2)).publish(eq(OutboxEventTypes.ASSIGNMENT_REMINDER_EMAIL), payloads.capture());
        assertThat(payloads.getAllValues()).containsExactly(
                new AssignmentReminderPayload(1L, 2L), new AssignmentReminderPayload(1L, 3L));
        assertThat(assignment.getReminderSentAt()).isEqualTo(clock.now);
        verify(assignmentRepository).save(assignment);
    }

    @Test
    void aReminderIsOnlyEverQueuedOncePerAssignment() {
        Assignment assignment = withId(new Assignment(quiz, ninth, clock.now.plus(Duration.ofHours(20)), clock.now), 1L);
        assignment.markReminderSent(clock.now.minusSeconds(60));
        when(assignmentRepository.findByIdForUpdate(1L)).thenReturn(Optional.of(assignment));

        service.queueReminders(1L);

        verify(publisher, never()).publish(any(), any());
    }

    @Test
    void noReminderIsQueuedBeforeTheLeadWindowOrAfterTheDeadline() {
        Assignment far = withId(new Assignment(quiz, ninth, clock.now.plus(Duration.ofDays(5)), clock.now), 1L);
        when(assignmentRepository.findByIdForUpdate(1L)).thenReturn(Optional.of(far));
        service.queueReminders(1L);
        assertThat(far.getReminderSentAt()).isNull();

        Assignment passed = withId(new Assignment(quiz, ninth, clock.now.plusSeconds(10), clock.now.minusSeconds(100)), 2L);
        when(assignmentRepository.findByIdForUpdate(2L)).thenReturn(Optional.of(passed));
        clock.now = clock.now.plusSeconds(20);
        service.queueReminders(2L);

        assertThat(passed.getReminderSentAt()).isNull();
        verify(publisher, never()).publish(any(), any());
    }

    @Test
    void anAssignmentWithNobodyPendingIsStillMarkedSoItIsNotRetried() {
        Assignment assignment = withId(new Assignment(quiz, ninth, clock.now.plus(Duration.ofHours(5)), clock.now), 1L);
        when(assignmentRepository.findByIdForUpdate(1L)).thenReturn(Optional.of(assignment));
        when(assignmentRepository.findByIdFetched(1L)).thenReturn(Optional.of(assignment));
        when(enrollmentRepository.findBySchoolClassIdFetchStudent(5L)).thenReturn(List.of());

        service.queueReminders(1L);

        verify(publisher, never()).publish(any(), any());
        assertThat(assignment.getReminderSentAt()).isEqualTo(clock.now);
    }

    // --- M1: homework of an unpublished quiz ---

    @Test
    void aStudentDoesNotSeeHomeworkWhoseQuizWasUnpublished() {
        User ana = student(1L, "Ana Pop");
        Quiz pulled = withId(new Quiz("Retras", null), 11L); // a draft: published once, then pulled back
        Assignment visible = assignment(1L);
        Assignment hidden = withId(new Assignment(pulled, ninth, due, clock.now), 2L);
        when(userRepository.findByEmail(ana.getEmail())).thenReturn(Optional.of(ana));
        when(enrollmentRepository.findClassIdsByStudentId(1L)).thenReturn(List.of(5L));
        when(assignmentRepository.findBySchoolClassIdsFetched(List.of(5L))).thenReturn(List.of(visible, hidden));

        assertThat(service.myAssignments(ana.getEmail()))
                .extracting(StudentAssignmentDto::quizTitle).containsExactly("Simulare EN");
    }

    @Test
    void noReminderIsQueuedWhileTheQuizIsUnpublishedAndTheAssignmentStaysUnreminded() {
        Quiz pulled = withId(new Quiz("Retras", null), 11L);
        Assignment assignment = withId(new Assignment(pulled, ninth, clock.now.plus(Duration.ofHours(20)), clock.now), 1L);
        when(assignmentRepository.findByIdForUpdate(1L)).thenReturn(Optional.of(assignment));

        service.queueReminders(1L);

        verify(publisher, never()).publish(any(), any());
        assertThat(assignment.getReminderSentAt()).isNull(); // republishing it later still gets the reminder out
    }

    // --- reminders for parents ---

    private Assignment dueSoonWithRoster(User... students) {
        Assignment assignment = withId(new Assignment(quiz, ninth, clock.now.plus(Duration.ofHours(20)), clock.now), 1L);
        when(assignmentRepository.findByIdForUpdate(1L)).thenReturn(Optional.of(assignment));
        when(enrollmentRepository.findBySchoolClassIdFetchStudent(5L))
                .thenReturn(java.util.Arrays.stream(students).map(s -> new Enrollment(s, ninth)).toList());
        when(attemptRepository.findForAssignment(eq(10L), any(), eq(assignment.getCreatedAt()))).thenReturn(List.of());
        return assignment;
    }

    private User withParent(User child, long parentId) {
        User parent = withId(new User("parinte" + parentId + "@scoala.ro", "Parinte " + parentId, Role.PARENT), parentId);
        child.linkParent(parent);
        return child;
    }

    @Test
    void theLinkedParentOfAStudentWhoHasNotHandedInIsRemindedToo() {
        User ana = withParent(student(1L, "Ana Pop"), 50L);
        User bob = student(2L, "Bob Ionescu"); // no parent linked
        dueSoonWithRoster(ana, bob);

        service.queueReminders(1L);

        ArgumentCaptor<Object> payloads = ArgumentCaptor.forClass(Object.class);
        verify(publisher, times(3)).publish(eq(OutboxEventTypes.ASSIGNMENT_REMINDER_EMAIL), payloads.capture());
        assertThat(payloads.getAllValues()).containsExactly(
                new AssignmentReminderPayload(1L, 1L),
                new AssignmentReminderPayload(1L, 1L, AssignmentReminderPayload.Recipient.PARENT),
                new AssignmentReminderPayload(1L, 2L));
    }

    @Test
    void parentsAreLeftOutWhenTheSettingIsOff() {
        AssignmentService withoutParents = new AssignmentService(
                assignmentRepository, overrideRepository, quizRepository, schoolClassRepository, enrollmentRepository,
                attemptRepository, userRepository, publisher, auditLog, notifications, clock, 24, false, true,
                new ConsentPolicy(false));
        dueSoonWithRoster(withParent(student(1L, "Ana Pop"), 50L));

        withoutParents.queueReminders(1L);

        verify(publisher, times(1)).publish(OutboxEventTypes.ASSIGNMENT_REMINDER_EMAIL, new AssignmentReminderPayload(1L, 1L));
    }

    // --- one student's exception: own deadline, or excused ---

    private AssignmentOverride override(Assignment assignment, User who, Instant ownDue, boolean excused) {
        AssignmentOverride o = new AssignmentOverride(assignment, who, clock.now);
        o.moveDeadline(ownDue);
        o.excuse(excused);
        return o;
    }

    private void stubStudentInClass(User who) {
        when(userRepository.findById(who.getId())).thenReturn(Optional.of(who));
        when(enrollmentRepository.existsByStudentIdAndSchoolClassId(who.getId(), 5L)).thenReturn(true);
    }

    @Test
    void aStudentCanGetTheirOwnLaterDeadline() {
        Assignment assignment = assignment(1L);
        User bob = student(2L, "Bob Ionescu");
        when(assignmentRepository.findByIdFetched(1L)).thenReturn(Optional.of(assignment));
        stubStudentInClass(bob);
        Instant ownDue = due.plus(Duration.ofDays(4));

        service.setOverride(1L, 2L, ownDue, false);

        ArgumentCaptor<AssignmentOverride> saved = ArgumentCaptor.forClass(AssignmentOverride.class);
        verify(overrideRepository).save(saved.capture());
        assertThat(saved.getValue().getDueAt()).isEqualTo(ownDue);
        assertThat(saved.getValue().isExcused()).isFalse();
        assertThat(saved.getValue().getStudent()).isSameAs(bob);
        // 10:00 UTC is 13:00 in Bucharest in October
        verify(auditLog).record(new AuditEvent(AuditAction.HOMEWORK_OVERRIDE_SET, 1L, "Simulare EN · Clasa a 9-a",
                "termenul clasei → termen 12.10.2026 13:00", 2L, null));
    }

    @Test
    void aStudentCanBeExcusedAndTheExcuseTakenBack() {
        Assignment assignment = assignment(1L);
        User bob = student(2L, "Bob Ionescu");
        when(assignmentRepository.findByIdFetched(1L)).thenReturn(Optional.of(assignment));
        stubStudentInClass(bob);
        AssignmentOverride existing = override(assignment, bob, null, true);
        when(overrideRepository.findOne(1L, 2L)).thenReturn(Optional.empty(), Optional.of(existing));

        service.setOverride(1L, 2L, null, true);
        verify(auditLog).record(new AuditEvent(AuditAction.HOMEWORK_OVERRIDE_SET, 1L, "Simulare EN · Clasa a 9-a",
                "termenul clasei → scutit", 2L, null));

        service.setOverride(1L, 2L, null, false); // nothing left to say: the row goes

        verify(overrideRepository).delete(existing);
        verify(auditLog).record(new AuditEvent(AuditAction.HOMEWORK_OVERRIDE_REMOVED, 1L, "Simulare EN · Clasa a 9-a",
                "scutit → termenul clasei", 2L, null));
    }

    @Test
    void settingTheSameExceptionAgainWritesNoJournalRow() {
        Assignment assignment = assignment(1L);
        User bob = student(2L, "Bob Ionescu");
        when(assignmentRepository.findByIdFetched(1L)).thenReturn(Optional.of(assignment));
        stubStudentInClass(bob);
        when(overrideRepository.findOne(1L, 2L)).thenReturn(Optional.of(override(assignment, bob, null, true)));

        service.setOverride(1L, 2L, null, true);

        verify(auditLog, never()).record(any());
    }

    @Test
    void anOwnDeadlineMustBeInTheFuture() {
        Assignment assignment = assignment(1L);
        when(assignmentRepository.findByIdFetched(1L)).thenReturn(Optional.of(assignment));
        stubStudentInClass(student(2L, "Bob Ionescu"));

        assertThatThrownBy(() -> service.setOverride(1L, 2L, clock.now.minusSeconds(1), false))
                .isInstanceOf(InvalidAssignmentException.class)
                .hasMessageContaining("viitor");
        verify(overrideRepository, never()).save(any());
    }

    @Test
    void onlyAStudentOfTheHomeworksClassCanGetAnException() {
        Assignment assignment = assignment(1L);
        User stranger = student(3L, "Cris Rus");
        when(assignmentRepository.findByIdFetched(1L)).thenReturn(Optional.of(assignment));
        when(userRepository.findById(3L)).thenReturn(Optional.of(stranger));
        when(enrollmentRepository.existsByStudentIdAndSchoolClassId(3L, 5L)).thenReturn(false);

        assertThatThrownBy(() -> service.setOverride(1L, 3L, null, true))
                .isInstanceOf(InvalidAssignmentException.class)
                .hasMessageContaining("clasa acestei teme");
        verify(overrideRepository, never()).save(any());
    }

    @Test
    void theStatusJudgesLatenessByTheStudentsOwnDeadlineAndShowsTheException() {
        Assignment assignment = assignment(1L);
        User ana = student(1L, "Ana Pop");
        User bob = student(2L, "Bob Ionescu");
        stubRoster(assignment, ana, bob);
        Instant bobsDue = due.plus(Duration.ofDays(3));
        when(overrideRepository.findByAssignmentId(1L)).thenReturn(List.of(
                override(assignment, ana, null, true), override(assignment, bob, bobsDue, false)));
        when(attemptRepository.findForAssignment(eq(10L), any(), eq(assignment.getCreatedAt())))
                .thenReturn(List.of(attemptOf(bob, 101L, true, due.plus(Duration.ofDays(1)))));

        List<StudentStatusDto> status = service.status(1L);

        assertThat(status).extracting(StudentStatusDto::excused).containsExactly(true, false);
        assertThat(status).extracting(StudentStatusDto::ownDueAt).containsExactly(null, bobsDue);
        assertThat(status.get(1).late()).isFalse(); // after the class deadline, before his own
    }

    @Test
    void anExcusedStudentIsLeftOutOfTheCounts() {
        Assignment assignment = assignment(1L);
        User ana = student(1L, "Ana Pop");
        User bob = student(2L, "Bob Ionescu");
        when(assignmentRepository.findAllFetched()).thenReturn(List.of(assignment));
        when(enrollmentRepository.findBySchoolClassIdInFetchStudent(Set.of(5L)))
                .thenReturn(List.of(ana, bob).stream().map(s -> new Enrollment(s, ninth)).toList());
        when(overrideRepository.findByAssignmentIdIn(List.of(1L))).thenReturn(List.of(override(assignment, bob, null, true)));

        AssignmentSummaryDto summary = service.list().get(0);

        assertThat(summary.enrolled()).isEqualTo(1);
        assertThat(summary.notStarted()).isEqualTo(1);
        assertThat(summary.excused()).isEqualTo(1);
    }

    private void stubMyHomework(User who, Assignment... assignments) {
        when(userRepository.findByEmail(who.getEmail())).thenReturn(Optional.of(who));
        when(enrollmentRepository.findClassIdsByStudentId(who.getId())).thenReturn(List.of(5L));
        when(assignmentRepository.findBySchoolClassIdsFetched(List.of(5L))).thenReturn(List.of(assignments));
        when(attemptRepository.findByStudentIdAndQuizIdIn(eq(who.getId()), any())).thenReturn(List.of());
    }

    @Test
    void aStudentSeesTheirOwnDeadlineAndIsNotOverdueBeforeIt() {
        User ana = student(1L, "Ana Pop");
        Assignment assignment = assignment(1L);
        stubMyHomework(ana, assignment);
        Instant ownDue = due.plus(Duration.ofDays(5));
        when(overrideRepository.findByStudentId(1L)).thenReturn(List.of(override(assignment, ana, ownDue, false)));
        clock.now = due.plus(Duration.ofDays(1)); // past the class deadline

        assertThat(service.myAssignments(ana.getEmail())).singleElement().satisfies(a -> {
            assertThat(a.dueAt()).isEqualTo(ownDue);
            assertThat(a.overdue()).isFalse();
            assertThat(a.excused()).isFalse();
        });
    }

    @Test
    void excusedHomeworkNotHandedInIsHiddenFromTheStudentButShownToTheTeacher() {
        User ana = student(1L, "Ana Pop");
        Assignment assignment = assignment(1L);
        stubMyHomework(ana, assignment);
        when(overrideRepository.findByStudentId(1L)).thenReturn(List.of(override(assignment, ana, null, true)));
        clock.now = due.plus(Duration.ofDays(1));

        assertThat(service.myAssignments(ana.getEmail())).isEmpty();
        assertThat(service.myAssignments(ana.getEmail(), true)).singleElement().satisfies(a -> {
            assertThat(a.excused()).isTrue();
            assertThat(a.overdue()).isFalse();
        });
    }

    @Test
    void noReminderGoesToAnExcusedStudentOrOneWithTheirOwnDeadline() {
        User ana = student(1L, "Ana Pop");
        User bob = student(2L, "Bob Ionescu");
        Assignment assignment = dueSoonWithRoster(ana, bob, student(3L, "Cris Rus"));
        when(overrideRepository.findByAssignmentId(1L)).thenReturn(List.of(
                override(assignment, ana, null, true), override(assignment, bob, due.plus(Duration.ofDays(9)), false)));

        service.queueReminders(1L);

        verify(publisher, times(1)).publish(any(), any());
        verify(publisher).publish(OutboxEventTypes.ASSIGNMENT_REMINDER_EMAIL, new AssignmentReminderPayload(1L, 3L));
    }

    // --- one homework for several classes at once ---

    @Test
    void oneDialogGivesTheHomeworkToEachChosenClass() {
        stubLookups();
        SchoolClass tenth = withId(new SchoolClass("Clasa a 10-a", null), 6L);
        when(schoolClassRepository.findById(6L)).thenReturn(Optional.of(tenth));

        List<Assignment> created = service.createForClasses(10L, List.of(5L, 6L, 5L), due); // a repeat counts once

        assertThat(created).extracting(a -> a.getSchoolClass().getName()).containsExactly("Clasa a 9-a", "Clasa a 10-a");
        verify(assignmentRepository, times(2)).save(any(Assignment.class));
    }

    @Test
    void atLeastOneClassIsNeeded() {
        assertThatThrownBy(() -> service.createForClasses(10L, List.of(), due))
                .isInstanceOf(InvalidAssignmentException.class)
                .hasMessageContaining("cel puțin o clasă");
    }

    // --- catch-up homework for some students only ---

    private void stubClassRoster(User... students) {
        when(enrollmentRepository.findBySchoolClassIdFetchStudent(5L))
                .thenReturn(java.util.Arrays.stream(students).map(s -> new Enrollment(s, ninth)).toList());
    }

    @Test
    void homeworkForSomeStudentsIsGivenOnlyToThem() {
        stubLookups();
        User ana = student(1L, "Ana Pop");
        User bob = student(2L, "Bob Ionescu");
        User cris = student(3L, "Cris Rus");
        stubClassRoster(ana, bob, cris);

        Assignment created = service.createForStudents(10L, 5L, List.of(1L, 3L, 3L), due);

        assertThat(created.getStudentIds()).containsExactlyInAnyOrder(1L, 3L);
        assertThat(created.isFor(1L)).isTrue();
        assertThat(created.isFor(2L)).isFalse();
        ArgumentCaptor<AuditEvent> event = ArgumentCaptor.forClass(AuditEvent.class);
        verify(auditLog).record(event.capture());
        assertThat(event.getValue().action()).isEqualTo(AuditAction.HOMEWORK_ASSIGNED);
        assertThat(event.getValue().details()).contains("doar pentru 2 elevi");
    }

    @Test
    void homeworkForSomeStudentsNeedsAtLeastOneStudentOfTheClass() {
        stubLookups();
        User ana = student(1L, "Ana Pop");
        User gone = student(4L, "Cont sters");
        ReflectionTestUtils.setField(gone, "erased", true);
        stubClassRoster(ana, gone);

        assertThatThrownBy(() -> service.createForStudents(10L, 5L, List.of(), due))
                .isInstanceOf(InvalidAssignmentException.class)
                .hasMessageContaining("cel puțin un elev");
        assertThatThrownBy(() -> service.createForStudents(10L, 5L, List.of(1L, 99L), due))
                .isInstanceOf(InvalidAssignmentException.class)
                .hasMessageContaining("nu sunt în clasă");
        assertThatThrownBy(() -> service.createForStudents(10L, 5L, List.of(4L), due))
                .isInstanceOf(InvalidAssignmentException.class);

        verify(assignmentRepository, never()).save(any());
    }

    @Test
    void theStatusAndSummaryOfHomeworkForSomeStudentsCountOnlyThem() {
        Assignment assignment = assignment(1L);
        assignment.restrictTo(List.of(1L, 3L));
        User ana = student(1L, "Ana Pop");
        User bob = student(2L, "Bob Ionescu");
        User cris = student(3L, "Cris Rus");
        stubRoster(assignment, ana, bob, cris);
        when(assignmentRepository.findAllFetched()).thenReturn(List.of(assignment));
        when(attemptRepository.findForAssignment(eq(10L), any(), eq(assignment.getCreatedAt())))
                .thenReturn(List.of(attemptOf(ana, 100L, true, due.minus(Duration.ofHours(2)))));

        assertThat(service.status(1L)).extracting(StudentStatusDto::fullName).containsExactly("Ana Pop", "Cris Rus");
        when(enrollmentRepository.findBySchoolClassIdInFetchStudent(Set.of(5L)))
                .thenReturn(List.of(ana, bob, cris).stream().map(s -> new Enrollment(s, ninth)).toList());
        when(attemptRepository.findForAssignments(eq(Set.of(10L)), any(), eq(assignment.getCreatedAt())))
                .thenReturn(List.of(attemptOf(ana, 100L, true, due.minus(Duration.ofHours(2)))));
        AssignmentSummaryDto summary = service.list().get(0);
        assertThat(summary.enrolled()).isEqualTo(2);
        assertThat(summary.done()).isEqualTo(1);
        assertThat(summary.notStarted()).isEqualTo(1);
        assertThat(summary.forStudents()).isEqualTo(2);
    }

    @Test
    void aWholeClassHomeworkSaysSoInItsSummary() {
        Assignment assignment = assignment(1L);
        when(assignmentRepository.findAllFetched()).thenReturn(List.of(assignment));
        stubClassRoster(student(1L, "Ana Pop"));

        assertThat(service.list().get(0).forStudents()).isZero();
    }

    @Test
    void aStudentNotChosenDoesNotSeeTheHomework() {
        User ana = student(1L, "Ana Pop");
        User bob = student(2L, "Bob Ionescu");
        Assignment catchUp = assignment(1L);
        catchUp.restrictTo(List.of(1L));
        when(enrollmentRepository.findClassIdsByStudentId(any())).thenReturn(List.of(5L));
        when(assignmentRepository.findBySchoolClassIdsFetched(List.of(5L))).thenReturn(List.of(catchUp));
        when(attemptRepository.findByStudentIdAndQuizIdIn(any(), any())).thenReturn(List.of());
        when(userRepository.findByEmail(ana.getEmail())).thenReturn(Optional.of(ana));
        when(userRepository.findByEmail(bob.getEmail())).thenReturn(Optional.of(bob));

        assertThat(service.myAssignments(ana.getEmail())).hasSize(1);
        assertThat(service.myAssignments(bob.getEmail())).isEmpty();
        assertThat(service.myAssignments(bob.getEmail(), true)).isEmpty();
    }

    @Test
    void theReminderOfHomeworkForSomeStudentsGoesOnlyToThem() {
        Assignment assignment = withId(new Assignment(quiz, ninth, clock.now.plus(Duration.ofHours(20)), clock.now), 1L);
        assignment.restrictTo(List.of(2L));
        when(assignmentRepository.findByIdForUpdate(1L)).thenReturn(Optional.of(assignment));
        stubClassRoster(student(1L, "Ana Pop"), student(2L, "Bob Ionescu"));
        when(attemptRepository.findForAssignment(eq(10L), any(), eq(assignment.getCreatedAt()))).thenReturn(List.of());

        service.queueReminders(1L);

        verify(publisher).publish(OutboxEventTypes.ASSIGNMENT_REMINDER_EMAIL, new AssignmentReminderPayload(1L, 2L));
        verify(publisher, times(1)).publish(any(), any());
    }

    @Test
    void anExceptionIsOnlyForAStudentTheHomeworkIsFor() {
        Assignment assignment = assignment(1L);
        assignment.restrictTo(List.of(1L));
        User bob = student(2L, "Bob Ionescu");
        when(assignmentRepository.findByIdFetched(1L)).thenReturn(Optional.of(assignment));
        when(userRepository.findById(2L)).thenReturn(Optional.of(bob));
        when(enrollmentRepository.attends(2L, 5L)).thenReturn(true);

        assertThatThrownBy(() -> service.setOverride(1L, 2L, null, true))
                .isInstanceOf(InvalidAssignmentException.class);
        verify(overrideRepository, never()).save(any());
    }

    @Test
    void aQuizAlreadyGivenToTheClassCanBeGivenAgainAsCatchUp() {
        stubLookups();
        when(assignmentRepository.existsByQuizIdAndSchoolClassIdAndCatchUpFalse(10L, 5L)).thenReturn(true);
        stubClassRoster(student(1L, "Ana Pop"));

        Assignment created = service.createForStudents(10L, 5L, List.of(1L), due);

        assertThat(created.isCatchUp()).isTrue();
        assertThatThrownBy(() -> service.create(10L, 5L, due)).isInstanceOf(AssignmentConflictException.class);
    }

    // --- scheduled release (V64) ---

    @Test
    void aHomeworkCanBeScheduledToAppearLaterAndTheJournalSaysWhen() {
        stubLookups();
        Instant release = clock.now.plus(Duration.ofDays(1));

        Assignment created = service.create(10L, 5L, due, release);

        assertThat(created.getAvailableFrom()).isEqualTo(release);
        assertThat(created.opensAt()).isEqualTo(release);
        ArgumentCaptor<AuditEvent> event = ArgumentCaptor.forClass(AuditEvent.class);
        verify(auditLog).record(event.capture());
        assertThat(event.getValue().details()).contains("apare");
    }

    @Test
    void onlyAHomeworkTheTestWasPublishedForHidesTheTestAndOnlyWithARelease() {
        stubLookups();
        Instant release = clock.now.plus(Duration.ofDays(1));

        assertThat(service.create(10L, 5L, due, release).isHidesQuiz()).isFalse();
        assertThat(service.create(10L, 5L, due, null, true).isHidesQuiz()).isFalse(); // nothing to wait for
        assertThat(service.create(10L, 5L, due, release, true).isHidesQuiz()).isTrue();
    }

    @Test
    void theReleaseMustBeInTheFutureAndBeforeTheDeadline() {
        stubLookups();

        assertThatThrownBy(() -> service.create(10L, 5L, due, clock.now))
                .isInstanceOf(InvalidAssignmentException.class).hasMessageContaining("viitor");
        assertThatThrownBy(() -> service.create(10L, 5L, due, due))
                .isInstanceOf(InvalidAssignmentException.class).hasMessageContaining("înainte de termen");
        verify(assignmentRepository, never()).save(any());
    }

    @Test
    void aScheduledHomeworkIsHiddenFromTheStudentUntilItsReleaseButShownToTheTeacher() {
        User ana = student(1L, "Ana Pop");
        Assignment assignment = assignment(1L);
        Instant release = clock.now.plus(Duration.ofDays(1));
        assignment.scheduleRelease(release);
        stubMyHomework(ana, assignment);

        assertThat(service.myAssignments(ana.getEmail())).isEmpty();
        assertThat(service.myAssignments(ana.getEmail(), true)).singleElement()
                .satisfies(a -> assertThat(a.availableFrom()).isEqualTo(release));

        clock.now = release;
        assertThat(service.myAssignments(ana.getEmail())).singleElement()
                .satisfies(a -> assertThat(a.availableFrom()).isNull());
    }

    @Test
    void theSummarySaysWhenAScheduledHomeworkAppears() {
        Assignment assignment = assignment(1L);
        Instant release = clock.now.plus(Duration.ofDays(1));
        assignment.scheduleRelease(release);
        when(assignmentRepository.findByIdFetched(1L)).thenReturn(Optional.of(assignment));

        assertThat(service.summaryOf(1L).availableFrom()).isEqualTo(release);
        clock.now = release;
        assertThat(service.summaryOf(1L).availableFrom()).isNull();
    }

    @Test
    void noReminderIsQueuedBeforeTheReleaseAndTheHomeworkStaysUnreminded() {
        Assignment assignment = withId(new Assignment(quiz, ninth, clock.now.plus(Duration.ofHours(20)), clock.now), 1L);
        assignment.scheduleRelease(clock.now.plus(Duration.ofHours(2)));
        when(assignmentRepository.findByIdForUpdate(1L)).thenReturn(Optional.of(assignment));

        service.queueReminders(1L);

        verify(publisher, never()).publish(any(), any());
        assertThat(assignment.getReminderSentAt()).isNull();
    }

    @Test
    void aScheduledHomeworkCanBeGivenNowOrMovedButNotHiddenOnceVisible() {
        Assignment assignment = assignment(1L);
        assignment.scheduleRelease(clock.now.plus(Duration.ofDays(1)));
        when(assignmentRepository.findById(1L)).thenReturn(Optional.of(assignment));
        when(assignmentRepository.save(assignment)).thenReturn(assignment);

        service.setRelease(1L, clock.now.plus(Duration.ofDays(2)));
        assertThat(assignment.getAvailableFrom()).isEqualTo(clock.now.plus(Duration.ofDays(2)));

        service.setRelease(1L, null);
        assertThat(assignment.getAvailableFrom()).isNull();
        verify(auditLog, times(2)).record(any());

        assertThatThrownBy(() -> service.setRelease(1L, clock.now.plus(Duration.ofDays(1))))
                .isInstanceOf(InvalidAssignmentException.class).hasMessageContaining("deja vizibilă");
    }

    @Test
    void aStudentsOwnDeadlineMustComeAfterTheHomeworkAppears() {
        Assignment assignment = assignment(1L);
        Instant release = clock.now.plus(Duration.ofDays(1));
        assignment.scheduleRelease(release);
        User bob = student(2L, "Bob Ionescu");
        when(assignmentRepository.findByIdFetched(1L)).thenReturn(Optional.of(assignment));
        stubStudentInClass(bob);

        assertThatThrownBy(() -> service.setOverride(1L, 2L, release, false))
                .isInstanceOf(InvalidAssignmentException.class).hasMessageContaining("după data la care apare");
        verify(overrideRepository, never()).save(any());

        service.setOverride(1L, 2L, release.plus(Duration.ofHours(1)), false);
        verify(overrideRepository).save(any());
    }

    @Test
    void theReleaseCannotMoveToOrPastAStudentsOwnDeadline() {
        Assignment assignment = assignment(1L);
        assignment.scheduleRelease(clock.now.plus(Duration.ofDays(1)));
        when(assignmentRepository.findById(1L)).thenReturn(Optional.of(assignment));
        AssignmentOverride bobs = new AssignmentOverride(assignment, student(2L, "Bob Ionescu"), clock.now);
        bobs.moveDeadline(clock.now.plus(Duration.ofDays(2)));
        AssignmentOverride excusedOnly = new AssignmentOverride(assignment, student(3L, "Dan Pop"), clock.now);
        excusedOnly.excuse(true);
        when(overrideRepository.findByAssignmentId(1L)).thenReturn(List.of(bobs, excusedOnly));

        assertThatThrownBy(() -> service.setRelease(1L, clock.now.plus(Duration.ofDays(2))))
                .isInstanceOf(InvalidAssignmentException.class).hasMessageContaining("Bob Ionescu");
        assertThat(assignment.getAvailableFrom()).isEqualTo(clock.now.plus(Duration.ofDays(1)));

        service.setRelease(1L, clock.now.plus(Duration.ofHours(30))); // still before Bob's own date
        assertThat(assignment.getAvailableFrom()).isEqualTo(clock.now.plus(Duration.ofHours(30)));
    }

    @Test
    void theDeadlineCannotMoveToOrBeforeTheRelease() {
        Assignment assignment = assignment(1L);
        Instant release = clock.now.plus(Duration.ofDays(1));
        assignment.scheduleRelease(release);
        when(assignmentRepository.findById(1L)).thenReturn(Optional.of(assignment));

        assertThatThrownBy(() -> service.reschedule(1L, release))
                .isInstanceOf(InvalidAssignmentException.class).hasMessageContaining("după data");
    }

    // --- "Trimite reminder": the teacher reminds now ---

    @Test
    void aManualReminderGoesToEveryoneWhoHasNotHandedInAndSaysHowManyGotIt() {
        User ana = student(1L, "Ana Pop");                   // handed in
        User bob = withParent(student(2L, "Bob Ionescu"), 9L); // not started, parent linked
        User cris = student(3L, "Cris Rus");                 // in progress
        User dan = student(4L, "Dan Mihai");                 // excused
        Assignment assignment = withId(new Assignment(quiz, ninth, clock.now.plus(Duration.ofDays(3)), clock.now), 1L);
        when(assignmentRepository.findByIdForUpdate(1L)).thenReturn(Optional.of(assignment));
        when(enrollmentRepository.findBySchoolClassIdFetchStudent(5L))
                .thenReturn(List.of(ana, bob, cris, dan).stream().map(s -> new Enrollment(s, ninth)).toList());
        when(overrideRepository.findByAssignmentId(1L)).thenReturn(List.of(override(assignment, dan, null, true)));
        when(attemptRepository.findForAssignment(eq(10L), any(), eq(assignment.getCreatedAt()))).thenReturn(List.of(
                attemptOf(ana, 100L, true, clock.now.minusSeconds(60)), attemptOf(cris, 101L, false, null)));

        ManualReminderDto sent = service.remindNow(1L);

        assertThat(sent).isEqualTo(new ManualReminderDto(2, 1, clock.now));
        ArgumentCaptor<Object> payloads = ArgumentCaptor.forClass(Object.class);
        verify(publisher, times(3)).publish(eq(OutboxEventTypes.ASSIGNMENT_REMINDER_EMAIL), payloads.capture());
        assertThat(payloads.getAllValues()).containsExactly(
                new AssignmentReminderPayload(1L, 2L),
                new AssignmentReminderPayload(1L, 2L, AssignmentReminderPayload.Recipient.PARENT),
                new AssignmentReminderPayload(1L, 3L));
        assertThat(assignment.getManualReminderAt()).isEqualTo(clock.now);
        verify(assignmentRepository).save(assignment);
        // In the journal without names: how many, not who.
        verify(auditLog).record(new AuditEvent(AuditAction.HOMEWORK_REMINDER_SENT, 1L, "Simulare EN · Clasa a 9-a",
                "2 elevi, 1 părinte", null, null));
    }

    @Test
    void aManualReminderDoesNotCountStudentsWhoseAccountWaitsForTheAgreement() {
        AssignmentService strict = new AssignmentService(
                assignmentRepository, overrideRepository, quizRepository, schoolClassRepository, enrollmentRepository,
                attemptRepository, userRepository, publisher, auditLog, notifications, clock, 24, true, true,
                new ConsentPolicy(true));
        User ana = student(1L, "Ana Pop");
        dueSoonWithRoster(ana, student(2L, "Bob Ionescu"));

        assertThatThrownBy(() -> strict.remindNow(1L)).isInstanceOf(AssignmentConflictException.class)
                .hasMessageContaining("nu au încă acordul");

        ana.changeConsent(ConsentState.GIVEN, false);
        assertThat(strict.remindNow(1L).students()).isEqualTo(1);
    }

    @Test
    void aSecondManualReminderWaitsTwelveHours() {
        Assignment assignment = dueSoonWithRoster(student(1L, "Ana Pop"));
        assignment.markManualReminderSent(clock.now.minus(Duration.ofHours(11)));

        assertThatThrownBy(() -> service.remindNow(1L))
                .isInstanceOf(AssignmentConflictException.class)
                .hasMessageContaining("Ai trimis deja un reminder");
        verify(publisher, never()).publish(any(), any());

        clock.now = clock.now.plus(Duration.ofHours(1)); // 12 h after the last one
        when(attemptRepository.findForAssignment(eq(10L), any(), eq(assignment.getCreatedAt()))).thenReturn(List.of());
        assertThat(service.remindNow(1L).students()).isEqualTo(1);
    }

    @Test
    void aManualReminderInsideTheLastDaySparesTheStudentsTheAutomaticOne() {
        Assignment soon = dueSoonWithRoster(student(1L, "Ana Pop")); // due in 20 h, the lead time is 24 h

        service.remindNow(1L);

        assertThat(soon.getReminderSentAt()).isEqualTo(clock.now);
    }

    @Test
    void aManualReminderDaysBeforeLeavesTheAutomaticOneForTheLastDay() {
        Assignment early = withId(new Assignment(quiz, ninth, clock.now.plus(Duration.ofDays(4)), clock.now), 1L);
        when(assignmentRepository.findByIdForUpdate(1L)).thenReturn(Optional.of(early));
        when(enrollmentRepository.findBySchoolClassIdFetchStudent(5L)).thenReturn(List.of(new Enrollment(student(1L, "Ana Pop"), ninth)));

        service.remindNow(1L);

        assertThat(early.getReminderSentAt()).isNull();
        assertThat(early.getManualReminderAt()).isEqualTo(clock.now);
    }

    @Test
    void noManualReminderAfterTheDeadlineBeforeTheReleaseOrForAnUnpublishedQuiz() {
        Assignment passed = withId(new Assignment(quiz, ninth, clock.now.plusSeconds(10), clock.now.minusSeconds(100)), 1L);
        when(assignmentRepository.findByIdForUpdate(1L)).thenReturn(Optional.of(passed));
        clock.now = clock.now.plusSeconds(20);
        assertThatThrownBy(() -> service.remindNow(1L)).isInstanceOf(AssignmentConflictException.class)
                .hasMessageContaining("Termenul a trecut");

        Assignment scheduled = withId(new Assignment(quiz, ninth, clock.now.plus(Duration.ofDays(3)), clock.now), 2L);
        scheduled.scheduleRelease(clock.now.plus(Duration.ofDays(1)));
        when(assignmentRepository.findByIdForUpdate(2L)).thenReturn(Optional.of(scheduled));
        assertThatThrownBy(() -> service.remindNow(2L)).isInstanceOf(AssignmentConflictException.class)
                .hasMessageContaining("nu a apărut încă");

        Quiz pulled = withId(new Quiz("Retras", null), 11L);
        Assignment unpublished = withId(new Assignment(pulled, ninth, clock.now.plus(Duration.ofDays(3)), clock.now), 3L);
        when(assignmentRepository.findByIdForUpdate(3L)).thenReturn(Optional.of(unpublished));
        assertThatThrownBy(() -> service.remindNow(3L)).isInstanceOf(AssignmentConflictException.class)
                .hasMessageContaining("nu e publicat");

        verify(publisher, never()).publish(any(), any());
        verify(auditLog, never()).record(any());
    }

    @Test
    void noManualReminderWhenNobodyIsLeftToRemind() {
        User ana = student(1L, "Ana Pop");
        Assignment assignment = dueSoonWithRoster(ana);
        when(attemptRepository.findForAssignment(eq(10L), any(), eq(assignment.getCreatedAt())))
                .thenReturn(List.of(attemptOf(ana, 100L, true, clock.now.minusSeconds(60))));

        assertThatThrownBy(() -> service.remindNow(1L)).isInstanceOf(AssignmentConflictException.class)
                .hasMessageContaining("Nu e nimeni de anunțat");
        assertThat(assignment.getManualReminderAt()).isNull();
    }

    @Test
    void anUnknownHomeworkCannotBeReminded() {
        when(assignmentRepository.findByIdForUpdate(1L)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> service.remindNow(1L)).isInstanceOf(AssignmentNotFoundException.class);
    }

    // --- the bell (V86) ---

    @Test
    void aNewHomeworkRingsTheBellOfEveryStudentOfTheClassButAnErasedOne() {
        stubLookups();
        User ana = student(1L, "Ana Pop");
        User gone = student(2L, "Cont sters");
        ReflectionTestUtils.setField(gone, "erased", true);
        stubClassRoster(ana, gone);

        service.create(10L, 5L, due);

        verify(notifications).notifyMany(eq(List.of(ana)), eq(NotificationType.ASSIGNMENT_NEW),
                contains("Simulare EN"), anyString(), eq("/quizzes"));
    }

    @Test
    void aScheduledHomeworkRingsNoBellBeforeItAppears() {
        stubLookups();
        stubClassRoster(student(1L, "Ana Pop"));

        service.create(10L, 5L, due, clock.now.plus(Duration.ofDays(1)));

        verifyNoInteractions(notifications);
    }

    @Test
    void homeworkForSomeStudentsRingsOnlyTheirBell() {
        stubLookups();
        User ana = student(1L, "Ana Pop");
        User bob = student(2L, "Bob Ionescu");
        stubClassRoster(ana, bob);

        service.createForStudents(10L, 5L, List.of(2L), due);

        verify(notifications).notifyMany(eq(List.of(bob)), eq(NotificationType.ASSIGNMENT_NEW),
                anyString(), anyString(), eq("/quizzes"));
    }

    @Test
    void aFollowUpHomeworkLeavesTheBellToTheFollowUp() {
        stubLookups();
        stubClassRoster(student(1L, "Ana Pop"));

        service.createForStudents(10L, 5L, List.of(1L), due, null, false);

        verify(notifications, never()).notifyMany(anyList(), any(), anyString(), anyString(), anyString());
    }

    @Test
    void theDueSoonReminderRingsOnlyTheBellOfWhoHasNotHandedIn() {
        User ana = student(1L, "Ana Pop");
        User bob = student(2L, "Bob Ionescu");
        Assignment assignment = dueSoonWithRoster(ana, bob);
        when(attemptRepository.findForAssignment(eq(10L), any(), eq(assignment.getCreatedAt())))
                .thenReturn(List.of(attemptOf(ana, 100L, true, clock.now)));

        service.queueReminders(1L);

        verify(notifications).notify(eq(bob), eq(NotificationType.ASSIGNMENT_DUE_SOON), contains("Simulare EN"),
                anyString(), eq("/quizzes"));
        verify(notifications, never()).notify(eq(ana), any(), anyString(), anyString(), anyString());
    }

    // --- the bell when a scheduled homework appears (V87) ---

    @Test
    void aHomeworkGivenNowIsMarkedAnnouncedSoTheReleaseJobNeverRingsItAgain() {
        stubLookups();
        stubClassRoster(student(1L, "Ana Pop"));

        Assignment created = service.create(10L, 5L, due);

        assertThat(created.getAnnouncedAt()).isEqualTo(clock.now);
    }

    @Test
    void aFollowUpHomeworkIsMarkedAnnouncedToo() {
        stubLookups();
        stubClassRoster(student(1L, "Ana Pop"));

        Assignment created = service.createForStudents(10L, 5L, List.of(1L), due, null, false);

        assertThat(created.getAnnouncedAt()).isEqualTo(clock.now);
    }

    @Test
    void theReleaseJobLooksUpScheduledHomeworkWhoseMomentHasCome() {
        when(assignmentRepository.findIdsDueForRelease(clock.now)).thenReturn(List.of(4L, 7L));

        assertThat(service.findDueForReleaseIds()).containsExactly(4L, 7L);
    }

    @Test
    void aScheduledHomeworkRingsTheBellOnceWhenItAppears() {
        stubLookups();
        User ana = student(1L, "Ana Pop");
        stubClassRoster(ana);
        Instant release = clock.now.plus(Duration.ofDays(1));
        Assignment scheduled = service.create(10L, 5L, due, release);
        assertThat(scheduled.getAnnouncedAt()).isNull();
        when(assignmentRepository.findByIdForUpdate(1L)).thenReturn(Optional.of(scheduled));

        service.announceRelease(1L); // too early: nothing
        verifyNoInteractions(notifications);

        clock.now = release.plus(Duration.ofMinutes(1));
        service.announceRelease(1L);
        service.announceRelease(1L); // a second run, or a second instance: still once

        verify(notifications, times(1)).notifyMany(eq(List.of(ana)), eq(NotificationType.ASSIGNMENT_NEW),
                contains("Simulare EN"), anyString(), eq("/quizzes"));
        assertThat(scheduled.getAnnouncedAt()).isEqualTo(clock.now);
    }

    @Test
    void aScheduledHomeworkWhoseTestWasUnpublishedWaitsForTheRepublish() {
        stubLookups();
        stubClassRoster(student(1L, "Ana Pop"));
        Instant release = clock.now.plus(Duration.ofDays(1));
        Assignment scheduled = service.create(10L, 5L, due, release);
        when(assignmentRepository.findByIdForUpdate(1L)).thenReturn(Optional.of(scheduled));
        clock.now = release.plus(Duration.ofMinutes(1));
        quiz.unpublish();

        service.announceRelease(1L);

        verifyNoInteractions(notifications);
        assertThat(scheduled.getAnnouncedAt()).isNull();
    }

    @Test
    void givenNowRingsAndMarksItSoTheJobDoesNotRingItAgain() {
        stubLookups();
        User ana = student(1L, "Ana Pop");
        stubClassRoster(ana);
        Assignment scheduled = service.create(10L, 5L, due, clock.now.plus(Duration.ofDays(1)));
        when(assignmentRepository.findById(1L)).thenReturn(Optional.of(scheduled));
        when(assignmentRepository.findByIdForUpdate(1L)).thenReturn(Optional.of(scheduled));

        service.setRelease(1L, null);
        service.announceRelease(1L);

        verify(notifications, times(1)).notifyMany(eq(List.of(ana)), eq(NotificationType.ASSIGNMENT_NEW),
                anyString(), anyString(), eq("/quizzes"));
        assertThat(scheduled.getAnnouncedAt()).isEqualTo(clock.now);
    }

    // --- "termen aproape" without the email switch ---

    private AssignmentService withoutEmails() {
        return new AssignmentService(
                assignmentRepository, overrideRepository, quizRepository, schoolClassRepository, enrollmentRepository,
                attemptRepository, userRepository, publisher, auditLog, notifications, clock, 24, true, false,
                new ConsentPolicy(false));
    }

    @Test
    void withTheEmailsOffTheDueSoonReminderStillRingsTheBellButQueuesNoEmail() {
        User ana = withParent(student(1L, "Ana Pop"), 50L);
        Assignment assignment = dueSoonWithRoster(ana);

        withoutEmails().queueReminders(1L);

        verify(notifications).notify(eq(ana), eq(NotificationType.ASSIGNMENT_DUE_SOON), anyString(), anyString(),
                eq("/quizzes"));
        verify(publisher, never()).publish(any(), any());
        assertThat(assignment.getReminderSentAt()).isEqualTo(clock.now); // done: never rung twice
    }

    @Test
    void withTheEmailsOffAStudentsOwnDeadlineStillRingsTheBell() {
        User ana = student(1L, "Ana Pop");
        Assignment assignment = withId(new Assignment(quiz, ninth, due, clock.now), 1L);
        AssignmentOverride own = withId(new AssignmentOverride(assignment, ana, clock.now), 9L);
        own.moveDeadline(clock.now.plus(Duration.ofHours(20)));
        when(overrideRepository.findByIdForUpdate(9L)).thenReturn(Optional.of(own));
        when(assignmentRepository.findByIdFetched(1L)).thenReturn(Optional.of(assignment));
        when(enrollmentRepository.attends(1L, 5L)).thenReturn(true);
        when(attemptRepository.findForAssignment(eq(10L), any(), any())).thenReturn(List.of());

        withoutEmails().queueOwnDeadlineReminder(9L);

        verify(notifications).notify(eq(ana), eq(NotificationType.ASSIGNMENT_DUE_SOON), anyString(), anyString(),
                eq("/quizzes"));
        verify(publisher, never()).publish(any(), any());
        assertThat(own.getReminderSentAt()).isEqualTo(clock.now);
    }

    @Test
    void theTeachersManualReminderStillEmailsWithTheAutomaticEmailsOff() {
        User ana = student(1L, "Ana Pop");
        dueSoonWithRoster(ana);

        withoutEmails().remindNow(1L);

        verify(publisher).publish(OutboxEventTypes.ASSIGNMENT_REMINDER_EMAIL, new AssignmentReminderPayload(1L, 1L));
        verify(notifications).notify(eq(ana), eq(NotificationType.ASSIGNMENT_DUE_SOON), anyString(), anyString(),
                eq("/quizzes"));
    }
}
