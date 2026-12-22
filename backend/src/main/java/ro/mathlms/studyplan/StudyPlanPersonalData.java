package ro.mathlms.studyplan;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import ro.mathlms.common.ErasureStep;

/** What {@code studyplan} holds about a person, for the GDPR endpoints. */
@Configuration(proxyBeanMethods = false)
public class StudyPlanPersonalData {

    @Bean
    @Order(50)
    public ErasureStep studyPlanErasure(EnGoalService goals) {
        // the EN target, the estimate day by day, the pins (V84), the steps done (V116)
        return erasure -> goals.eraseStudent(erasure.userId());
    }
}
