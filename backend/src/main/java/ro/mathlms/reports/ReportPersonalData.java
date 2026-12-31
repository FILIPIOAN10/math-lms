package ro.mathlms.reports;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import ro.mathlms.common.ErasureStep;
import ro.mathlms.common.ExportSection;
import tools.jackson.databind.JsonNode;

import java.util.Objects;

/** What {@code reports} holds about a person, for the GDPR endpoints. */
@Configuration(proxyBeanMethods = false)
public class ReportPersonalData {

    @Bean
    @Order(160)
    public ExportSection reportExport(ProgressReportService reports) {
        return (userId, archive) -> archive.put("progressReports", reports.storedFor(userId).stream()
                .map(r -> new ExportedReport(r.className(), r.from().toString(), r.to().toString(), r.teacherComment(),
                        Objects.toString(r.sharedAt(), null), Objects.toString(r.parentSeenAt(), null), r.report()))
                .toList());
    }

    @Bean
    @Order(130)
    public ErasureStep reportErasure(NamedParameterJdbcTemplate jdbc) {
        // Frozen copies naming the student, with the teacher's words about them.
        return erasure -> jdbc.update("delete from progress_reports where student_id = :id",
                        new MapSqlParameterSource("id", erasure.userId()));
    }

    /**
     * A progress report for the parents (7.4): the teacher's comment and, once sent, the report as the parent got it;
     * {@code sharedAt} and {@code report} null = not sent yet.
     */
    record ExportedReport(String className, String from, String to, String teacherComment, String sharedAt,
                          String parentSeenAt, JsonNode report) {
    }
}
