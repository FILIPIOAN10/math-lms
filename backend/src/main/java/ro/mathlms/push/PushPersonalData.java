package ro.mathlms.push;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import ro.mathlms.common.ErasureStep;

/** What {@code push} holds about a person, for the GDPR endpoints. */
@Configuration(proxyBeanMethods = false)
public class PushPersonalData {

    @Bean
    @Order(70)
    public ErasureStep pushErasure(PushSubscriptionRepository subscriptions, NotificationPreferenceRepository preferences) {
        return erasure -> {
            subscriptions.deleteAllByUserId(erasure.userId());
            preferences.deleteAllByUserId(erasure.userId());
        };
    }
}
