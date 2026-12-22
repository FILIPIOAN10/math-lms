package ro.mathlms.tutor;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import ro.mathlms.common.ErasureStep;

/** What {@code tutor} holds about a person, for the GDPR endpoints. */
@Configuration(proxyBeanMethods = false)
public class TutorPersonalData {

    @Bean
    @Order(40)
    public ErasureStep tutorErasure(StudentTutorService studentTutor) {
        // the AI box's unanswered questions (their own words) and its day counters
        return erasure -> studentTutor.eraseStudent(erasure.userId());
    }
}
