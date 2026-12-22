package ro.mathlms.content;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import ro.mathlms.common.ErasureStep;

/** What {@code content} holds about a person, for the GDPR endpoints. */
@Configuration(proxyBeanMethods = false)
public class ContentPersonalData {

    @Bean
    @Order(20)
    public ErasureStep enrollmentErasure(EnrollmentRepository enrollments) {
        return erasure -> enrollments.deleteByStudentId(erasure.userId());
    }
}
