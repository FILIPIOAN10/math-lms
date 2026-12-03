package ro.mathlms.quiz;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Duration;
import java.util.Collection;
import java.util.List;

/**
 * Removes deleted questions for good (V93): every night those deleted more than a day ago - long past the 10 minutes
 * "Anulează" has - with their options, hints, parts and picture; and, when a whole test goes, the deleted questions it
 * still holds (they would keep the test's row).
 */
@Component
public class DeletedQuestionPurger {

    private static final Logger log = LoggerFactory.getLogger(DeletedQuestionPurger.class);

    private final QuizItemRepository items;
    private final QuestionImageService images;
    private final Clock clock;
    private final Duration keep;

    public DeletedQuestionPurger(QuizItemRepository items, QuestionImageService images, Clock clock,
                                 @Value("${app.quiz.deleted-retention-hours:24}") long keepHours) {
        this.items = items;
        this.images = images;
        this.clock = clock;
        this.keep = Duration.ofHours(keepHours);
    }

    @Scheduled(cron = "${app.quiz.deleted-purge-cron:0 45 3 * * *}", zone = "Europe/Bucharest")
    public void purgeOnSchedule() {
        int purged = purgeOld();
        if (purged > 0) {
            log.info("Purged {} deleted questions", purged);
        }
    }

    @Transactional
    public int purgeOld() {
        return purge(items.findDeletedBefore(clock.instant().minus(keep)));
    }

    /** Joins the caller's transaction (deleting a test). */
    @Transactional
    public int purgeOfQuiz(Long quizId) {
        return purge(items.findDeletedOfQuiz(quizId));
    }

    private int purge(List<Long> ids) {
        if (ids.isEmpty()) {
            return 0;
        }
        Collection<String> pictures = items.imageKeysOf(ids);
        items.purgeOptions(ids);
        items.purgeHints(ids);
        items.purgeParts(ids);
        int purged = items.purgeItems(ids);
        pictures.forEach(images::deleteAfterCommit);
        return purged;
    }
}
