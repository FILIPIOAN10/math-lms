package ro.mathlms.review;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * "Amintește-mi să exersez la": every five minutes, on the minute (the chosen times are kept in steps of five), rings
 * the students whose time has just come. Each student is a transaction of their own; one failing never stops the rest.
 */
@Component
public class StudyReminderJob {

    private static final Logger log = LoggerFactory.getLogger(StudyReminderJob.class);

    private final StudyReminderService service;

    public StudyReminderJob(StudyReminderService service) {
        this.service = service;
    }

    @Scheduled(cron = "${app.review.reminder-cron:0 */5 * * * *}", zone = "Europe/Bucharest")
    public void tick() {
        try {
            for (Long studentId : service.dueNow()) {
                try {
                    service.remind(studentId);
                } catch (Exception e) {
                    log.error("The study reminder of student {} failed", studentId, e);
                }
            }
        } catch (Exception e) {
            log.error("Study reminder tick failed", e); // never let a bad tick kill the scheduler thread
        }
    }
}
