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
                .map(n -> new BellEntry(n.type().name(), n.title(), n.body(), n.createdAt().toString(),
                        n.readAt() == null ? null : n.readAt().toString()))
                .toList());
    }

    @Bean
    @Order(100)
    public ErasureStep notificationErasure(NamedParameterJdbcTemplate jdbc) {
        // The bell's texts name tests and people. Their foreign key cascades only when the user row goes, and a
        // tombstone keeps it.
        return erasure -> {
            jdbc.update("delete from notifications where user_id = :id",
                    new MapSqlParameterSource("id", erasure.userId()));
            forgetName(jdbc, erasure.fullName());
        };
    }

    /**
     * The entries in other people's bells ("Lucrare predată: Ana Pop") stay, without the name. Nothing says whom an
     * entry is about, so a namesake's lose it too: better than a name that stays. Whole words only, "Ana Pop" is not
     * "Ana Popescu".
     */
    private static void forgetName(NamedParameterJdbcTemplate jdbc, String fullName) {
        if (fullName == null || fullName.isBlank()) {
            return;
        }
        String literal = fullName.strip().replaceAll("([^\\p{L}\\p{N}\\s])", "\\\\$1");
        jdbc.update("""
                update notifications
                   set title = left(regexp_replace(title, :name, :nobody, 'g'), 200),
                       body = left(regexp_replace(body, :name, :nobody, 'g'), 500)
                 where title ~ :name or body ~ :name
                """, new MapSqlParameterSource("name", "(?<!\\w)" + literal + "(?!\\w)").addValue("nobody", "Utilizator șters"));
    }

    /** One notification of the in-app bell (V86); {@code readAt} null = never read. */
    record BellEntry(String type, String title, String body, String createdAt, String readAt) {
    }
}
