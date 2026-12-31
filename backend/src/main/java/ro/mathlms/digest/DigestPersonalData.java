package ro.mathlms.digest;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import ro.mathlms.common.ErasureStep;
import ro.mathlms.common.ExportSection;

/** What {@code digest} holds about a person, for the GDPR endpoints. */
@Configuration(proxyBeanMethods = false)
public class DigestPersonalData {

    @Bean
    @Order(110)
    public ExportSection digestExport(WeeklyDigestService digests) {
        return (userId, archive) -> archive.put("weeklySummaries", digests.all(userId).stream()
                .map(d -> new WeeklySummary(d.weekStart().toString(), d.questions(), d.minutes(), d.testsHandedIn(),
                        d.homeworkMissed()))
                .toList());
    }

    @Bean
    @Order(120)
    public ErasureStep digestErasure(NamedParameterJdbcTemplate jdbc) {
        return erasure -> {
            MapSqlParameterSource id = new MapSqlParameterSource("id", erasure.userId());
            jdbc.update("delete from weekly_digests where student_id = :id", id);
            // A teacher's own; about their students, so it is not in the teacher's export
            jdbc.update("delete from teacher_digests where teacher_id = :id", id);
        };
    }

    /** One Monday summary (V90), as kept. */
    record WeeklySummary(String weekStart, int questions, int minutes, int testsHandedIn, int homeworkMissed) {
    }
}
