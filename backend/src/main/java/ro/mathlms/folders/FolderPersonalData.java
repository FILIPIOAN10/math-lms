package ro.mathlms.folders;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.JdbcTemplate;
import ro.mathlms.common.ErasureStep;

/** What {@code folders} holds about a person, for the GDPR endpoints: the names a teacher typed. */
@Configuration(proxyBeanMethods = false)
public class FolderPersonalData {

    @Bean
    @Order(121)
    public ErasureStep folderErasure(JdbcTemplate jdbc) {
        return erasure -> jdbc.update("DELETE FROM quiz_folders WHERE owner_id = ?", erasure.userId());
    }
}
