package ro.mathlms.gdpr;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import ro.mathlms.storage.FileService;

import java.util.List;

/**
 * Deletes the files of erased accounts listed in {@code gdpr_file_deletion}, a batch of 20 at a time. A row goes only
 * once its file is deleted; a failure is logged and tried again on the next run. A file already gone counts as
 * deleted (neither the disk nor S3 complains), and SKIP LOCKED lets two instances share the list.
 */
@Component
public class GdprFileDeletionJob {

    private static final Logger log = LoggerFactory.getLogger(GdprFileDeletionJob.class);
    static final int BATCH = 20;

    private final NamedParameterJdbcTemplate jdbc;
    private final FileService files;
    private final TransactionTemplate tx;

    public GdprFileDeletionJob(NamedParameterJdbcTemplate jdbc, FileService files, TransactionTemplate tx) {
        this.jdbc = jdbc;
        this.files = files;
        this.tx = tx;
    }

    @Scheduled(fixedDelayString = "${app.gdpr.file-delete-interval-ms:60000}",
               initialDelayString = "${app.gdpr.file-delete-initial-delay-ms:15000}")
    public void run() {
        try {
            // Batch after batch while they come full and make progress; a batch that only fails waits for the next run.
            int deleted;
            do {
                deleted = deleteQueued();
            } while (deleted == BATCH);
        } catch (RuntimeException e) {
            log.error("GDPR file deletion failed", e); // never let a bad run kill the scheduler thread
        }
    }

    /** One batch, in one transaction. Returns how many files were deleted (and their rows removed). */
    public int deleteQueued() {
        Integer done = tx.execute(status -> {
            record Queued(String path, String name) { }
            List<Queued> batch = jdbc.query("SELECT storage_path, image_name FROM gdpr_file_deletion"
                            + " ORDER BY storage_path, image_name LIMIT " + BATCH + " FOR UPDATE SKIP LOCKED",
                    new MapSqlParameterSource(), (rs, n) -> new Queued(rs.getString(1), rs.getString(2)));
            int count = 0;
            for (Queued file : batch) {
                try {
                    files.deleteImage(file.path(), file.name());
                } catch (Exception e) {
                    log.warn("Erased account file {}/{} could not be deleted, will retry: {}", file.path(), file.name(),
                            e.toString());
                    continue;
                }
                jdbc.update("DELETE FROM gdpr_file_deletion WHERE storage_path = :path AND image_name = :name",
                        new MapSqlParameterSource("path", file.path()).addValue("name", file.name()));
                count++;
            }
            return count;
        });
        return done == null ? 0 : done;
    }
}
