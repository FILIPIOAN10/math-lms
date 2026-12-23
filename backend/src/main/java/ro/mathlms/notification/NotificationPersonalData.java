package ro.mathlms.notification;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import ro.mathlms.common.ErasureStep;
import ro.mathlms.common.ExportSection;

/** What {@code notification} holds about a person, for the GDPR endpoints. */
@Configuration(proxyBeanMethods = false)
public class NotificationPersonalData {

    @Bean
    @Order(90)
    public ExportSection notificationExport(NotificationService notifications) {
        return (userId, archive) -> archive.put("notifications", notifications.allOf(userId).stream()
                .map(n -> new BellEntry(n.type(), n.title(), n.body(), n.createdAt().toString(),
                        n.readAt() == null ? null : n.readAt().toString()))
                .toList());
    }

    @Bean
    @Order(100)
    public ErasureStep notificationErasure(NamedParameterJdbcTemplate jdbc) {
        // The bell's texts name tests and people. Their foreign key cascades only when the user row goes, and a
        // tombstone keeps it.
        return erasure -> jdbc.update("delete from notifications where user_id = :id",
                        new MapSqlParameterSource("id", erasure.userId()));
    }

    /** One notification of the in-app bell (V86); {@code readAt} null = never read. */
    record BellEntry(String type, String title, String body, String createdAt, String readAt) {
    }
}
