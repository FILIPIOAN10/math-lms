package ro.mathlms.push;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import ro.mathlms.common.ErasureStep;
import ro.mathlms.common.ExportSection;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.util.Objects;

/** What {@code push} holds about a person, for the GDPR endpoints. */
@Configuration(proxyBeanMethods = false)
public class PushPersonalData {

    @Bean
    @Order(120)
    public ExportSection pushExport(PushSubscriptionRepository subscriptions,
                                    NotificationPreferenceRepository preferences, UserRepository users) {
        return (userId, archive) -> {
            archive.put("pushSubscriptions", subscriptions.findAllByUserId(userId).stream()
                    .map(s -> new Device(s.getEndpoint(), s.getP256dh(), s.getAuth(), s.getUserAgent(),
                            s.getCreatedAt().toString(), Objects.toString(s.getLastUsedAt(), null)))
                    .toList());
            archive.put("pushPreferences", preferences.findAllByUserId(userId).stream()
                    .map(p -> new Preference(p.getType().name(), p.isPushEnabled()))
                    .toList());
            User user = users.findById(userId).orElseThrow();
            archive.put("pushQuietFrom", user.getQuietFrom().toString());
            archive.put("pushQuietTo", user.getQuietTo().toString());
            archive.put("studyReminderAt", Objects.toString(user.getStudyReminderAt(), null));
        };
    }

    @Bean
    @Order(70)
    public ErasureStep pushErasure(PushSubscriptionRepository subscriptions, NotificationPreferenceRepository preferences) {
        return erasure -> {
            subscriptions.deleteAllByUserId(erasure.userId());
            preferences.deleteAllByUserId(erasure.userId());
        };
    }

    /** A registered device/browser for PWA push. */
    record Device(String endpoint, String p256dh, String auth, String userAgent, String createdAt, String lastUsedAt) {
    }

    record Preference(String type, boolean enabled) {
    }
}
