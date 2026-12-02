package ro.mathlms.assignment;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * The "homework due soon" reminders, ~24 h before the deadline, for the students who have not handed in. Always on:
 * the reminder always rings the in-app bell; the emails go only with {@code app.notifications.assignment-reminder.enabled=true}
 * (decided by {@link AssignmentService}, so dev and tests never send mail by accident). Each assignment is its own
 * transaction; one failing assignment never stops the others.
 */
@Component
public class AssignmentReminderJob {

    private static final Logger log = LoggerFactory.getLogger(AssignmentReminderJob.class);

    private final AssignmentService service;

    public AssignmentReminderJob(AssignmentService service) {
        this.service = service;
    }

    @Scheduled(fixedDelayString = "${app.assignments.reminder-interval-ms:900000}",
            initialDelayString = "${app.assignments.reminder-initial-delay-ms:60000}")
    public void tick() {
        try {
            for (Long assignmentId : service.findDueForReminderIds()) {
                try {
                    service.queueReminders(assignmentId);
                } catch (Exception e) {
                    log.error("Queueing the reminders of assignment {} failed", assignmentId, e);
                }
            }
            // The students working to a date of their own: the class reminder above left them out.
            for (Long overrideId : service.findOwnDeadlinesDueForReminderIds()) {
                try {
                    service.queueOwnDeadlineReminder(overrideId);
                } catch (Exception e) {
                    log.error("Queueing the own-deadline reminder {} failed", overrideId, e);
                }
            }
        } catch (Exception e) {
            log.error("Assignment reminder tick failed", e); // never let a bad tick kill the scheduler thread
        }
    }
}
