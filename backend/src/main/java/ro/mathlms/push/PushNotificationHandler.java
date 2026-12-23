package ro.mathlms.push;

import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.notification.Notification;
import ro.mathlms.notification.NotificationRepository;
import ro.mathlms.outbox.OutboxDeferredException;
import ro.mathlms.outbox.OutboxEventTypes;
import ro.mathlms.outbox.OutboxHandler;
import ro.mathlms.outbox.OutboxPayloadCodec;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.List;

@Component
public class PushNotificationHandler implements OutboxHandler {
    private static final ZoneId BUCHAREST = ZoneId.of("Europe/Bucharest");

    private final PushProperties properties;
    private final OutboxPayloadCodec codec;
    private final NotificationRepository notifications;
    private final NotificationPreferenceRepository preferences;
    private final PushSubscriptionRepository subscriptions;
    private final UserRepository users;
    private final PushSender sender;
    private final Clock clock;

    public PushNotificationHandler(PushProperties properties, OutboxPayloadCodec codec,
                                   NotificationRepository notifications,
                                   NotificationPreferenceRepository preferences,
                                   PushSubscriptionRepository subscriptions, UserRepository users,
                                   PushSender sender, Clock clock) {
        this.properties = properties;
        this.codec = codec;
        this.notifications = notifications;
        this.preferences = preferences;
        this.subscriptions = subscriptions;
        this.users = users;
        this.sender = sender;
        this.clock = clock;
    }

    @Override public String eventType() { return OutboxEventTypes.PUSH_NOTIFICATION; }

    @Override
    @Transactional
    public void handle(String payload) {
        if (!properties.enabled()) return;
        NotificationPushPayload event = codec.deserialize(payload, NotificationPushPayload.class);
        Notification notification = notifications.findById(event.notificationId()).orElse(null);
        if (notification == null || notification.getReadAt() != null) return;
        if (!preferences.findByUserIdAndType(notification.getUserId(), notification.getType())
                .map(NotificationPreference::isPushEnabled).orElse(true)) return;

        User recipient = users.findById(notification.getUserId()).orElse(null);
        if (recipient == null || recipient.isErased()) return;
        List<PushSubscription> devices = subscriptions.findAllByUserId(notification.getUserId());
        if (devices.isEmpty()) return; // nobody to send to: nothing to keep for the end of the quiet hours either
        Instant now = clock.instant();
        Instant quietEnd = quietHoursEnd(now, recipient.getQuietFrom(), recipient.getQuietTo());
        if (quietEnd != null) throw new OutboxDeferredException(quietEnd, "Deferred during the user's quiet hours");

        String message = codec.serialize(new BrowserPushMessage(notification.getTitle(), notification.getBody(),
                notification.getLink() == null ? "/" : notification.getLink(), "notif-" + notification.getId()));
        for (PushSubscription subscription : devices) {
            int status = sender.send(subscription, message);
            if (status == 404 || status == 410) {
                subscriptions.delete(subscription);
                continue;
            }
            if (status < 200 || status >= 300) {
                throw new IllegalStateException("Push service returned HTTP " + status);
            }
            subscription.usedAt(clock.instant());
        }
    }

    /** Returns the next quiet-to instant if now is inside the configured interval; null otherwise. */
    static Instant quietHoursEnd(Instant now, LocalTime from, LocalTime to) {
        if (from.equals(to)) return null;
        ZonedDateTime local = now.atZone(BUCHAREST);
        LocalTime time = local.toLocalTime();
        boolean overnight = from.isAfter(to);
        boolean quiet = overnight ? !time.isBefore(from) || time.isBefore(to)
                : !time.isBefore(from) && time.isBefore(to);
        if (!quiet) return null;
        LocalDate endDate = overnight && !time.isBefore(from) ? local.toLocalDate().plusDays(1) : local.toLocalDate();
        return ZonedDateTime.of(endDate, to, BUCHAREST).toInstant();
    }

    public record BrowserPushMessage(String title, String body, String link, String tag) { }
}
