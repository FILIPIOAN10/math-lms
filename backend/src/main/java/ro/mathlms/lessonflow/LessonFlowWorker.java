package ro.mathlms.lessonflow;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import ro.mathlms.common.AiQueueWorker;
import ro.mathlms.outbox.SchedulingConfig;

/** Writes the lessons asked for, one at a time: several at once made Gemini answer "busy". */
@Component
class LessonFlowWorker extends AiQueueWorker {

    LessonFlowWorker(LessonFlowService service, LessonFlowProperties properties,
                     @Value("${app.ai.worker.enabled:true}") boolean workerEnabled) {
        super(service, properties.enabled() && workerEnabled, 1, "lesson(s)");
    }

    @Scheduled(fixedDelayString = "${app.ai.worker.interval-ms:3000}",
            initialDelayString = "${app.ai.worker.initial-delay-ms:20000}",
            scheduler = SchedulingConfig.AI_SCHEDULER)
    void tick() {
        drain();
    }
}
