package ro.mathlms.push;

/** Durable outbox pointer: the current notification content is read at delivery time. */
public record NotificationPushPayload(Long notificationId) {
}
