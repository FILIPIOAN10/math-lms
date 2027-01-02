package ro.mathlms.tutor;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.core.task.TaskExecutor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * Plan step 6: the tutor answers from the lessons the teacher approved and showed. After an approval, a correction or a
 * show / hide is committed, the approved and shown lessons are embedded again ({@link TutorIndexes}; only what changed is
 * paid for) - in the background, so the teacher never waits for it. Nothing while the tutor is off, and a failure only
 * leaves the index behind (logged; the next change catches up).
 */
@Component
public class LessonIndexTrigger {

    private static final Logger log = LoggerFactory.getLogger(LessonIndexTrigger.class);

    private final TutorProperties properties;
    private final TutorIndexes indexes;
    private final TaskExecutor executor;

    public LessonIndexTrigger(TutorProperties properties, TutorIndexes indexes,
                              @Qualifier("applicationTaskExecutor") TaskExecutor executor) {
        this.properties = properties;
        this.indexes = indexes;
        this.executor = executor;
    }

    /** Call inside the transaction that changed a lesson: the index is refreshed once it is committed. */
    public void lessonsChanged() {
        if (!properties.enabled()) {
            return;
        }
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    executor.execute(LessonIndexTrigger.this::refresh);
                }
            });
        } else {
            executor.execute(this::refresh);
        }
    }

    private void refresh() {
        try {
            TutorClient.IndexReport report = indexes.indexLessons();
            log.info("Lesson index: {} new, {} unchanged, {} removed", report.inserted(), report.unchanged(),
                    report.removed());
        } catch (RuntimeException e) {
            log.warn("Lesson index not refreshed: {}", e.getMessage());
        }
    }
}
