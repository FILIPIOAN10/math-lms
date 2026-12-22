package ro.mathlms.reports;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import ro.mathlms.common.ErasureStep;

/** What {@code reports} holds about a person, for the GDPR endpoints. */
@Configuration(proxyBeanMethods = false)
public class ReportPersonalData {

    @Bean
    @Order(130)
    public ErasureStep reportErasure(NamedParameterJdbcTemplate jdbc) {
        // Frozen copies naming the student, with the teacher's words about them.
        return erasure -> jdbc.update("delete from progress_reports where student_id = :id",
                        new MapSqlParameterSource("id", erasure.userId()));
    }
}
