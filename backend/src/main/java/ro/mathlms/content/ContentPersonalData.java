package ro.mathlms.content;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import ro.mathlms.common.ErasureStep;
import ro.mathlms.common.ExportSection;

/** What {@code content} holds about a person, for the GDPR endpoints. */
@Configuration(proxyBeanMethods = false)
public class ContentPersonalData {

    @Bean
    @Order(20)
    public ExportSection enrollmentExport(EnrollmentRepository enrollments) {
        return (userId, archive) -> archive.put("enrollments", enrollments.findByStudentId(userId).stream()
                .map(enrollment -> new EnrolledClass(enrollment.getSchoolClass().getName()))
                .toList());
    }

    @Bean
    @Order(20)
    public ErasureStep enrollmentErasure(EnrollmentRepository enrollments) {
        return erasure -> enrollments.deleteByStudentId(erasure.userId());
    }

    record EnrolledClass(String className) {
    }
}
