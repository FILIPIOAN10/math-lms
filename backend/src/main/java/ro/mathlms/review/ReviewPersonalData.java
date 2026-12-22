package ro.mathlms.review;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import ro.mathlms.common.ErasureStep;

/** What {@code review} holds about a person, for the GDPR endpoints. */
@Configuration(proxyBeanMethods = false)
public class ReviewPersonalData {

    @Bean
    @Order(60)
    public ErasureStep practiceErasure(ChapterPracticeLog practiceLog) {
        // the practice page's answers kept for the plan's ticks (V121)
        return erasure -> practiceLog.eraseStudent(erasure.userId());
    }
}
