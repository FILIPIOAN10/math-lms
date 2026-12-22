package ro.mathlms.notification;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import ro.mathlms.common.ErasureStep;

/** What {@code notification} holds about a person, for the GDPR endpoints. */
@Configuration(proxyBeanMethods = false)
public class NotificationPersonalData {

    @Bean
    @Order(100)
    public ErasureStep notificationErasure(NamedParameterJdbcTemplate jdbc) {
        // The bell's texts name tests and people. Their foreign key cascades only when the user row goes, and a
        // tombstone keeps it.
        return erasure -> jdbc.update("delete from notifications where user_id = :id",
                        new MapSqlParameterSource("id", erasure.userId()));
    }
}
