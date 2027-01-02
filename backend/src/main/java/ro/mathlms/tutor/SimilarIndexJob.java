package ro.mathlms.tutor;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import ro.mathlms.outbox.SchedulingConfig;
import org.springframework.stereotype.Component;

/**
 * „Dă-mi una asemănătoare": every night {@link TutorIndexes} embeds the questions and worked examples added or changed
 * since the night before (only their statements; paid, but a few cents for a whole bank), so the search finds them the
 * next day. Nothing while the tutor is switched off. A failure is only logged: tomorrow's run catches up.
 */
@Component
public class SimilarIndexJob {

    private static final Logger log = LoggerFactory.getLogger(SimilarIndexJob.class);

    private final TutorProperties properties;
    private final TutorIndexes indexes;

    public SimilarIndexJob(TutorProperties properties, TutorIndexes indexes) {
        this.properties = properties;
        this.indexes = indexes;
    }

    @Scheduled(cron = "${app.tutor.similar-index-cron:0 30 3 * * *}", zone = "Europe/Bucharest",
            scheduler = SchedulingConfig.AI_SCHEDULER)
    public void run() {
        if (!properties.enabled()) {
            return;
        }
        try {
            TutorClient.IndexReport report = indexes.indexSimilar();
            log.info("Similar index: {} new, {} unchanged, {} removed", report.inserted(), report.unchanged(),
                    report.removed());
        } catch (TutorException e) {
            log.warn("Similar index not refreshed tonight: {}", e.getMessage());
        }
    }
}
