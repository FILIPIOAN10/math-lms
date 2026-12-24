package ro.mathlms.assignment;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import ro.mathlms.auth.EmailService;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.outbox.OutboxEventTypes;
import ro.mathlms.outbox.OutboxHandler;
import ro.mathlms.outbox.OutboxPayloadCodec;
import ro.mathlms.quiz.QuizAttemptRepository;
import ro.mathlms.quiz.QuizStatus;
import ro.mathlms.user.ConsentPolicy;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.time.Clock;
import java.time.Instant;
import java.util.List;

/**
 * Sends one "homework due soon" email, with the deadline the student works to: their own one when the teacher gave them
 * one (V57), else the class one. Re-reads the current state at send time and stays silent when there is nothing to
 * tell any more: the assignment is gone, its quiz was unpublished, that deadline has passed, the student is excused,
 * erased, without the agreement for their account (V127), left the class or is not one of a catch-up homework's students, or has handed
 * in since the reminder was queued. A parent's copy also needs a parent still linked (and not erased) at send time. A mail failure throws, so the dispatcher backs off and retries.
 */
@Component
public class AssignmentReminderEmailHandler implements OutboxHandler {

    private static final Logger log = LoggerFactory.getLogger(AssignmentReminderEmailHandler.class);

    private final OutboxPayloadCodec codec;
    private final AssignmentRepository assignmentRepository;
    private final AssignmentOverrideRepository overrideRepository;
    private final UserRepository userRepository;
    private final EnrollmentRepository enrollmentRepository;
    private final QuizAttemptRepository attemptRepository;
    private final EmailService emailService;
    private final Clock clock;
    private final ConsentPolicy consentPolicy;

    public AssignmentReminderEmailHandler(OutboxPayloadCodec codec, AssignmentRepository assignmentRepository,
                                          AssignmentOverrideRepository overrideRepository,
                                          UserRepository userRepository, EnrollmentRepository enrollmentRepository,
                                          QuizAttemptRepository attemptRepository, EmailService emailService, Clock clock,
                                          ConsentPolicy consentPolicy) {
        this.codec = codec;
        this.assignmentRepository = assignmentRepository;
        this.overrideRepository = overrideRepository;
        this.userRepository = userRepository;
        this.enrollmentRepository = enrollmentRepository;
        this.attemptRepository = attemptRepository;
        this.emailService = emailService;
        this.clock = clock;
        this.consentPolicy = consentPolicy;
    }

    @Override
    public String eventType() {
        return OutboxEventTypes.ASSIGNMENT_REMINDER_EMAIL;
    }

    @Override
    public void handle(String payload) {
        AssignmentReminderPayload event = codec.deserialize(payload, AssignmentReminderPayload.class);
        Assignment assignment = assignmentRepository.findByIdFetched(event.assignmentId()).orElse(null);
        User student = userRepository.findById(event.studentId()).orElse(null);
        AssignmentOverride override = assignment == null || student == null ? null
                : overrideRepository.findOne(assignment.getId(), student.getId()).orElse(null);
        if (assignment == null || student == null || student.isErased() || consentPolicy.stops(student) || !assignment.isFor(student.getId())
                || !enrollmentRepository.attends(student.getId(), assignment.getSchoolClass().getId())
                || assignment.getQuiz().getStatus() != QuizStatus.PUBLISHED
                || AssignmentOverride.isExcused(override)
                || Instant.now(clock).isAfter(AssignmentOverride.dueAtFor(assignment, override))) {
            log.info("Reminder for assignment {} / student {} skipped: nothing left to remind",
                    event.assignmentId(), event.studentId());
            return;
        }
        boolean done = AssignmentProgress.of(assignment, attemptRepository.findForAssignment(
                assignment.getQuiz().getId(), List.of(student.getId()), assignment.opensAt())).isDone();
        if (done) {
            log.info("Reminder for assignment {} / student {} skipped: already handed in", event.assignmentId(), event.studentId());
            return;
        }
        if (event.forParent()) {
            // The parent at send time: an unlinked or erased parent gets nothing.
            User parent = student.getParent();
            if (parent == null || parent.isErased()) {
                log.info("Parent reminder for assignment {} / student {} skipped: no parent linked",
                        event.assignmentId(), event.studentId());
                return;
            }
            emailService.sendAssignmentReminderToParent(parent.getEmail(), student.getFullName(),
                    assignment.getQuiz().getTitle(), AssignmentOverride.dueAtFor(assignment, override), student.getId());
            return;
        }
        emailService.sendAssignmentReminder(student.getEmail(), student.getFullName(), assignment.getQuiz().getTitle(),
                AssignmentOverride.dueAtFor(assignment, override), assignment.getQuiz().getId());
    }
}
