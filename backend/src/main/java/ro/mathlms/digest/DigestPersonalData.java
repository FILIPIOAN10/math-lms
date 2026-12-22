package ro.mathlms.digest;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import ro.mathlms.common.ErasureStep;

/** What {@code digest} holds about a person, for the GDPR endpoints. */
@Configuration(proxyBeanMethods = false)
public class DigestPersonalData {

    @Bean
    @Order(120)
    public ErasureStep digestErasure(NamedParameterJdbcTemplate jdbc) {
        return erasure -> jdbc.update("delete from weekly_digests where student_id = :id",
                new MapSqlParameterSource("id", erasure.userId()));
    }
}
