package ro.mathlms.notification;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Nightly: read notifications older than 60 days are deleted, unread ones after 180 days. */
@Component
public class NotificationPurgeJob {

    private static final Logger log = LoggerFactory.getLogger(NotificationPurgeJob.class);

    private final NotificationService service;

    public NotificationPurgeJob(NotificationService service) {
        this.service = service;
    }

    @Scheduled(cron = "${app.notifications.purge-cron:0 40 4 * * *}")
    public void purge() {
        try {
            int deleted = service.purgeExpired();
            if (deleted > 0) {
                log.info("Deleted {} expired notifications (read > 60 days, unread > 180 days)", deleted);
            }
        } catch (Exception e) {
            log.error("Notification cleanup failed", e); // never let a bad run kill the scheduler thread
        }
    }
}
