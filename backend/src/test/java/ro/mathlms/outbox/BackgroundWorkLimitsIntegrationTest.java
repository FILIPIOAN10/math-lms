package ro.mathlms.outbox;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationContext;
import org.springframework.context.annotation.Import;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.JavaMailSenderImpl;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;
import org.springframework.util.ClassUtils;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.common.AiQueueWorker;
import ro.mathlms.tutor.SimilarIndexJob;

import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The background work cannot freeze itself. The AI jobs (each provider call up to a few minutes) run on their own
 * scheduler, so the live-session tick, the timed-test auto-submit and the outbox keep their threads; and an SMTP server
 * that stops answering times out instead of holding the outbox, and every email behind it, forever.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class BackgroundWorkLimitsIntegrationTest {

    @Autowired
    private ApplicationContext context;

    @Autowired
    @Qualifier("taskScheduler")
    private ThreadPoolTaskScheduler taskScheduler;

    @Autowired
    @Qualifier(SchedulingConfig.AI_SCHEDULER)
    private ThreadPoolTaskScheduler aiScheduler;

    @Autowired
    private JavaMailSender mailSender;

    @Test
    void the_ai_jobs_and_everything_else_have_separate_pools() {
        assertThat(taskScheduler).isNotSameAs(aiScheduler);
        assertThat(taskScheduler.getThreadNamePrefix()).isEqualTo("scheduling-");
        assertThat(taskScheduler.getScheduledThreadPoolExecutor().getCorePoolSize()).isEqualTo(4);
        assertThat(aiScheduler.getThreadNamePrefix()).isEqualTo("ai-scheduling-");

        List<String> aiJobs = new ArrayList<>();
        List<String> otherJobs = new ArrayList<>();
        for (String name : context.getBeanDefinitionNames()) {
            Class<?> found = context.getType(name);
            if (found == null) continue;
            Class<?> type = ClassUtils.getUserClass(found);
            if (!type.getName().startsWith("ro.mathlms")) continue;
            boolean ai = AiQueueWorker.class.isAssignableFrom(type) || type == SimilarIndexJob.class;
            for (Method method : type.getDeclaredMethods()) {
                Scheduled scheduled = method.getAnnotation(Scheduled.class);
                if (scheduled == null) continue;
                String job = type.getSimpleName() + "." + method.getName();
                if (ai) {
                    assertThat(scheduled.scheduler()).as(job).isEqualTo(SchedulingConfig.AI_SCHEDULER);
                    aiJobs.add(job);
                } else {
                    assertThat(scheduled.scheduler()).as(job).isEmpty();
                    otherJobs.add(job);
                }
            }
        }
        // one thread per AI job, so a long grading call does not hold back an import either
        assertThat(aiScheduler.getScheduledThreadPoolExecutor().getCorePoolSize()).isGreaterThanOrEqualTo(aiJobs.size());
        assertThat(aiJobs).contains("AiGradingWorker.tick", "AiImportWorker.tick", "BaremWorker.tick");
        assertThat(otherJobs).contains("LiveSessionService.tick", "AttemptExpiryJob.tick", "OutboxDispatcher.poll");
    }

    @Test
    void an_smtp_server_that_stops_answering_times_out() {
        var properties = ((JavaMailSenderImpl) mailSender).getJavaMailProperties();
        for (String key : List.of("mail.smtp.connectiontimeout", "mail.smtp.timeout", "mail.smtp.writetimeout")) {
            assertThat(properties.getProperty(key)).as(key).isNotBlank();
            assertThat(Integer.parseInt(properties.getProperty(key))).as(key).isBetween(1, 30_000);
        }
    }
}
