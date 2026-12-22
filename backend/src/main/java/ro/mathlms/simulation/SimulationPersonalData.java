package ro.mathlms.simulation;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import ro.mathlms.common.ErasureStep;

/** What {@code simulation} holds about a person, for the GDPR endpoints. */
@Configuration(proxyBeanMethods = false)
public class SimulationPersonalData {

    @Bean
    @Order(140)
    public ErasureStep simulationErasure(NamedParameterJdbcTemplate jdbc) {
        // 6.3: the simulation tests stay (marks, statistics), but their description names the student. A copy a
        // teacher made of one carries the same words without being a simulation; a namesake's own simulations
        // are left alone.
        return erasure -> jdbc.update(
                "update quizzes set description = :anonymous where description = :named"
                        + " and (not simulation or id in (select quiz_id from quiz_attempts where student_id = :id))",
                new MapSqlParameterSource("id", erasure.userId())
                        .addValue("named", EnSimulationService.descriptionFor(erasure.fullName()))
                        .addValue("anonymous", EnSimulationService.ANONYMOUS_DESCRIPTION));
    }
}
