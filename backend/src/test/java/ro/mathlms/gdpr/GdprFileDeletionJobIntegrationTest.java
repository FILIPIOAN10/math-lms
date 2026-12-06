package ro.mathlms.gdpr;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import ro.mathlms.TestcontainersConfiguration;

import java.nio.file.Files;
import java.nio.file.Path;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The files of an erased account, on real Postgres and the local disk: the job deletes each listed file and drops its
 * row; a file already gone counts as deleted; one that cannot be deleted keeps its row for the next run.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class GdprFileDeletionJobIntegrationTest {

    @Autowired private GdprFileDeletionJob job;
    @Autowired private NamedParameterJdbcTemplate jdbc;
    @Value("${app.storage.message-images-dir}") private String messageImagesDir;

    private void list(String name) {
        jdbc.update("INSERT INTO gdpr_file_deletion (storage_path, image_name) VALUES (:path, :name)",
                new MapSqlParameterSource("path", messageImagesDir).addValue("name", name));
    }

    private boolean listed(String name) {
        Integer n = jdbc.queryForObject("SELECT count(*) FROM gdpr_file_deletion WHERE storage_path = :path AND image_name = :name",
                new MapSqlParameterSource("path", messageImagesDir).addValue("name", name), Integer.class);
        return n != null && n > 0;
    }

    @Test
    void deletesTheListedFilesAndKeepsOnlyWhatFailedForTheNextRun() throws Exception {
        String stamp = String.valueOf(System.nanoTime());
        Path folder = Files.createDirectories(Path.of(messageImagesDir));
        String present = "gdpr-" + stamp + ".jpg";
        Files.write(folder.resolve(present), new byte[] {1, 2, 3});
        String alreadyGone = "gdpr-gone-" + stamp + ".jpg";
        String refused = "../gdpr-outside-" + stamp + ".jpg"; // the storage refuses a name outside its folder
        list(present);
        list(alreadyGone);
        list(refused);
        try {
            job.run();

            assertThat(Files.exists(folder.resolve(present))).isFalse();
            assertThat(listed(present)).isFalse();
            assertThat(listed(alreadyGone)).isFalse();
            assertThat(listed(refused)).isTrue(); // tried again on the next run
        } finally {
            jdbc.update("DELETE FROM gdpr_file_deletion WHERE image_name = :name", new MapSqlParameterSource("name", refused));
        }
    }
}
