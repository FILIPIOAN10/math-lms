package ro.mathlms.outbox;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.task.ThreadPoolTaskSchedulerBuilder;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;

/**
 * Turns on {@code @Scheduled}, with two pools. {@code taskScheduler} (spring.task.scheduling.*) runs the short jobs:
 * the live-session tick every second, the timed-test auto-submit, the outbox. {@link #AI_SCHEDULER} runs the AI jobs,
 * each a provider call of up to a few minutes, one thread per job: three busy AI workers used to leave a single thread
 * of the shared pool for everything else, so a live test stopped moving on and an expired paper waited to be handed in.
 */
@Configuration
@EnableScheduling
public class SchedulingConfig {

    /** {@code @Scheduled(scheduler = AI_SCHEDULER)} on every job that calls a model or the tutor. */
    public static final String AI_SCHEDULER = "aiScheduler";

    /**
     * The default pool, declared because a second scheduler bean switches Spring Boot's own off. Built from
     * spring.task.scheduling.* exactly as Boot would; {@code @Scheduled} without a scheduler finds it by this name.
     */
    @Bean(name = "taskScheduler")
    public ThreadPoolTaskScheduler taskScheduler(ThreadPoolTaskSchedulerBuilder builder) {
        return builder.build();
    }

    @Bean(name = AI_SCHEDULER)
    public ThreadPoolTaskScheduler aiScheduler(@Value("${app.ai.worker.scheduler-threads:5}") int threads) {
        ThreadPoolTaskScheduler scheduler = new ThreadPoolTaskScheduler();
        scheduler.setPoolSize(threads);
        scheduler.setThreadNamePrefix("ai-scheduling-");
        scheduler.setWaitForTasksToCompleteOnShutdown(false);
        return scheduler;
    }
}
