package ro.mathlms.assignment;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Rings the "Temă nouă" bell of homework scheduled for later once it appears (V87). Always on: it sends no email, it
 * only writes the in-app notifications. Each homework is its own transaction; one failing never stops the others.
 */
@Component
public class AssignmentReleaseJob {

    private static final Logger log = LoggerFactory.getLogger(AssignmentReleaseJob.class);

    private final AssignmentService service;

    public AssignmentReleaseJob(AssignmentService service) {
        this.service = service;
    }

    @Scheduled(fixedDelayString = "${app.assignments.release-interval-ms:60000}",
            initialDelayString = "${app.assignments.release-initial-delay-ms:60000}")
    public void tick() {
        try {
            for (Long assignmentId : service.findDueForReleaseIds()) {
                try {
                    service.announceRelease(assignmentId);
                } catch (Exception e) {
                    log.error("Announcing the release of assignment {} failed", assignmentId, e);
                }
            }
        } catch (Exception e) {
            log.error("Assignment release tick failed", e); // never let a bad tick kill the scheduler thread
        }
    }
}
