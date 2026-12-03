package ro.mathlms.digest;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import ro.mathlms.user.AccountStatus;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.time.LocalDate;
import java.util.List;

/**
 * Monday 08:00, Romanian time: last week's summary for every active student (C). Each student is their own
 * transaction; one failing never stops the rest, and a second run the same week rings nothing (see
 * {@link WeeklyDigestService#publish}). {@code app.digest.enabled=false} turns it off.
 */
@Component
public class WeeklyDigestJob {

    private static final Logger log = LoggerFactory.getLogger(WeeklyDigestJob.class);

    private final UserRepository userRepository;
    private final WeeklyDigestService service;
    private final boolean enabled;

    public WeeklyDigestJob(UserRepository userRepository, WeeklyDigestService service,
                           @Value("${app.digest.enabled:true}") boolean enabled) {
        this.userRepository = userRepository;
        this.service = service;
        this.enabled = enabled;
    }

    @Scheduled(cron = "${app.digest.cron:0 0 8 * * MON}", zone = "Europe/Bucharest")
    public void tick() {
        run();
    }

    /** One run; the answer is how many summaries were new. */
    public int run() {
        if (!enabled) {
            return 0;
        }
        int made = 0;
        try {
            LocalDate week = service.lastWeekStart();
            List<User> students = userRepository.findByRoleAndStatusAndErasedFalse(Role.STUDENT, AccountStatus.ACTIVE);
            for (User student : students) {
                try {
                    if (service.publish(student, week)) {
                        made++;
                    }
                } catch (Exception e) {
                    log.error("The weekly summary of student {} failed", student.getId(), e);
                }
            }
            log.info("Weekly summary of {}: {} new of {} active students", week, made, students.size());
        } catch (Exception e) {
            log.error("Weekly summary run failed", e); // never let a bad run kill the scheduler thread
        }
        return made;
    }
}
