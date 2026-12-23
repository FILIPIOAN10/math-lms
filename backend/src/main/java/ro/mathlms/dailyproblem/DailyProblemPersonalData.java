package ro.mathlms.dailyproblem;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import ro.mathlms.common.ErasureStep;
import ro.mathlms.common.ExportSection;

import java.util.Objects;

/** What {@code dailyproblem} holds about a person, for the GDPR endpoints. */
@Configuration(proxyBeanMethods = false)
public class DailyProblemPersonalData {

    @Bean
    @Order(155)
    public ExportSection dailyProblemExport(DailyProblemLog dailyProblems) {
        return (userId, archive) -> archive.put("dailyProblems", dailyProblems.of(userId).stream()
                .map(g -> new DailyProblem(g.statement(), g.givenAt().toString(),
                        g.result() == null ? null : g.result().name(), Objects.toString(g.answeredAt(), null)))
                .toList());
    }

    @Bean
    @Order(95)
    public ErasureStep dailyProblemErasure(DailyProblemLog dailyProblems) {
        return erasure -> dailyProblems.eraseStudent(erasure.userId());
    }

    /** A „Problema zilei” and how the student said it went: CORRECT / PARTIAL / WRONG, null = not finished. */
    record DailyProblem(String statement, String givenAt, String result, String answeredAt) {
    }
}
