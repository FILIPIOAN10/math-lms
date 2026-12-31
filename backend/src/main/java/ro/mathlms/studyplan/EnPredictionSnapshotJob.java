package ro.mathlms.studyplan;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import ro.mathlms.gamification.EnBadges;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import ro.mathlms.user.AccountStatus;
import ro.mathlms.user.ConsentPolicy;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.util.List;

/**
 * Keeps each active student's estimated EN grade once a day (V84), for the plan's chart against the target. Off unless
 * {@code app.en-snapshots.enabled=true} (on in production, see .env.prod.example): it reads every student's answers,
 * so dev and tests do not run it by accident. A student without the agreement for their account (V127) is left out. Each student is their own transaction; one failing never stops the rest.
 */
@Component
public class EnPredictionSnapshotJob {

    private static final Logger log = LoggerFactory.getLogger(EnPredictionSnapshotJob.class);

    private final UserRepository userRepository;
    private final StudyPlanService studyPlanService;
    private final boolean enabled;
    private final EnBadges enBadges;
    private final ConsentPolicy consentPolicy;

    @Autowired
    public EnPredictionSnapshotJob(UserRepository userRepository, StudyPlanService studyPlanService,
                                   @Value("${app.en-snapshots.enabled:false}") boolean enabled, EnBadges enBadges,
                                   ConsentPolicy consentPolicy) {
        this.userRepository = userRepository;
        this.studyPlanService = studyPlanService;
        this.enabled = enabled;
        this.enBadges = enBadges;
        this.consentPolicy = consentPolicy;
    }

    /** Without the EN badges, and with nobody asked for an agreement (the unit tests). */
    public EnPredictionSnapshotJob(UserRepository userRepository, StudyPlanService studyPlanService, boolean enabled) {
        this(userRepository, studyPlanService, enabled, null, new ConsentPolicy(false));
    }

    /** At night, Romanian time, by default: the day's answers are in and nobody is waiting on the server. */
    @Scheduled(cron = "${app.en-snapshots.cron:0 30 2 * * *}", zone = "Europe/Bucharest")
    public void tick() {
        run();
    }

    /** One run; the answer is how many estimates were kept (a student with too few answers has none yet). */
    public int run() {
        if (!enabled) {
            return 0;
        }
        int kept = 0;
        try {
            List<User> students = userRepository.findByRoleAndStatusAndErasedFalseAndDemoFalse(Role.STUDENT, AccountStatus.ACTIVE)
                    .stream().filter(student -> !consentPolicy.stops(student)).toList();
            for (User student : students) {
                try {
                    if (studyPlanService.snapshot(student)) {
                        kept++;
                    }
                    if (enBadges != null) {
                        enBadges.check(student); // CHAPTER_MASTERED, GOAL_REACHED
                    }
                } catch (Exception e) {
                    log.error("Keeping today's EN estimate of student {} failed", student.getId(), e);
                }
            }
            log.info("Kept today's EN estimate for {} of {} active students", kept, students.size());
        } catch (Exception e) {
            log.error("EN estimate snapshot run failed", e); // never let a bad run kill the scheduler thread
        }
        return kept;
    }
}
