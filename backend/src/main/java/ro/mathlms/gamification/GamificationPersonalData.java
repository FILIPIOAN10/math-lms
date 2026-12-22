package ro.mathlms.gamification;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import ro.mathlms.common.ErasureStep;

/** What {@code gamification} holds about a person, for the GDPR endpoints. */
@Configuration(proxyBeanMethods = false)
public class GamificationPersonalData {

    @Bean
    @Order(110)
    public ErasureStep gamificationErasure(NamedParameterJdbcTemplate jdbc) {
        return erasure -> {
            // The person's own activity (V88-V89); a tombstone keeps the user row, so nothing cascades.
            var who = new MapSqlParameterSource("id", erasure.userId());
            jdbc.update("delete from student_badges where student_id = :id", who);
            jdbc.update("delete from daily_goals where student_id = :id", who);
        };
    }
}
