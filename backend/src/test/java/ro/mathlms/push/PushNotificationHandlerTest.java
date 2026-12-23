package ro.mathlms.push;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;
import ro.mathlms.notification.Notification;
import ro.mathlms.notification.NotificationRepository;
import ro.mathlms.notification.NotificationType;
import ro.mathlms.outbox.OutboxDeferredException;
import ro.mathlms.outbox.OutboxPayloadCodec;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class PushNotificationHandlerTest {
    @Mock NotificationRepository notifications;
    @Mock NotificationPreferenceRepository preferences;
    @Mock PushSubscriptionRepository subscriptions;
    @Mock UserRepository users;
    @Mock PushSender sender;

    private OutboxPayloadCodec codec;
    private PushNotificationHandler handler;
    private Notification notification;
    private User recipient;
    private PushSubscription subscription;

    @BeforeEach
    void setUp() {
        Instant now = Instant.parse("2026-12-03T20:30:00Z"); // 22:30 in Bucharest
        codec = new OutboxPayloadCodec();
        handler = new PushNotificationHandler(new PushProperties(true, "public", "private", "mailto:test@example.com"),
                codec, notifications, preferences, subscriptions, users, sender, Clock.fixed(now, ZoneId.of("UTC")));
        notification = org.mockito.Mockito.mock(Notification.class);
        recipient = new User("student@example.com", "Elev Test", Role.STUDENT);
        ReflectionTestUtils.setField(recipient, "id", 7L);
        subscription = new PushSubscription(7L, "https://fcm.googleapis.com/fcm/send/abc", "p256dh", "auth",
                "Chrome", now);
        lenient().when(notifications.findById(44L)).thenReturn(Optional.of(notification));
        lenient().when(notification.getId()).thenReturn(44L);
        lenient().when(notification.getUserId()).thenReturn(7L);
        lenient().when(notification.getType()).thenReturn(NotificationType.RESULT_READY);
        lenient().when(notification.getTitle()).thenReturn("Lucrarea a fost corectată");
        lenient().when(notification.getBody()).thenReturn("Test 1");
        lenient().when(notification.getLink()).thenReturn("/rezultate/1");
        lenient().when(users.findById(7L)).thenReturn(Optional.of(recipient));
        lenient().when(subscriptions.findAllByUserId(7L)).thenReturn(List.of(subscription));
    }

    @Test
    void readNotificationIsNotPushed() {
        when(notification.getReadAt()).thenReturn(Instant.now());
        handler.handle(codec.serialize(new NotificationPushPayload(44L)));
        verify(sender, never()).send(org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.anyString());
    }

    @Test
    void disabledTypeIsNotPushed() {
        when(notification.getReadAt()).thenReturn(null);
        when(preferences.findByUserIdAndType(7L, NotificationType.RESULT_READY))
                .thenReturn(Optional.of(new NotificationPreference(7L, NotificationType.RESULT_READY, false)));
        handler.handle(codec.serialize(new NotificationPushPayload(44L)));
        verify(sender, never()).send(org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.anyString());
    }

    @Test
    void defersDuringQuietHoursUntilSevenInBucharest() {
        when(notification.getReadAt()).thenReturn(null);
        when(preferences.findByUserIdAndType(7L, NotificationType.RESULT_READY)).thenReturn(Optional.empty());
        OutboxDeferredException error = assertThrows(OutboxDeferredException.class,
                () -> handler.handle(codec.serialize(new NotificationPushPayload(44L))));
        assertEquals(Instant.parse("2026-12-04T05:00:00Z"), error.retryAt());
        verify(sender, never()).send(org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.anyString());
    }

    @Test
    void withoutADeviceNothingWaitsForTheEndOfTheQuietHours() {
        when(notification.getReadAt()).thenReturn(null);
        when(preferences.findByUserIdAndType(7L, NotificationType.RESULT_READY)).thenReturn(Optional.empty());
        when(subscriptions.findAllByUserId(7L)).thenReturn(List.of());
        handler.handle(codec.serialize(new NotificationPushPayload(44L))); // no OutboxDeferredException
        verify(sender, never()).send(org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.anyString());
    }

    @Test
    void pushService410RemovesTheExpiredSubscription() {
        // Same instant as the fixed clock but outside the quiet interval.
        PushNotificationHandler daytime = new PushNotificationHandler(
                new PushProperties(true, "public", "private", "mailto:test@example.com"), codec, notifications,
                preferences, subscriptions, users, sender,
                Clock.fixed(Instant.parse("2026-12-03T10:00:00Z"), ZoneId.of("UTC")));
        when(notification.getReadAt()).thenReturn(null);
        when(preferences.findByUserIdAndType(7L, NotificationType.RESULT_READY)).thenReturn(Optional.empty());
        when(sender.send(org.mockito.ArgumentMatchers.eq(subscription), org.mockito.ArgumentMatchers.anyString())).thenReturn(410);
        daytime.handle(codec.serialize(new NotificationPushPayload(44L)));
        verify(subscriptions).delete(subscription);
    }

    @Test
    void quietHoursHandleTheEarlyMorningPartOfAnOvernightWindow() {
        Instant now = Instant.parse("2026-12-04T04:30:00Z"); // 06:30 in Bucharest
        assertEquals(Instant.parse("2026-12-04T05:00:00Z"),
                PushNotificationHandler.quietHoursEnd(now, LocalTime.of(22, 0), LocalTime.of(7, 0)));
    }
}
