package ro.mathlms.notification;

import java.time.Instant;

public final class NotificationDtos {

    private NotificationDtos() {
    }

    /** One bell row. {@code readAt} null = unread; {@code link} a route of the SPA, or null. */
    public record NotificationDto(Long id, NotificationType type, String title, String body, String link,
                                  Instant createdAt, Instant readAt) {
        static NotificationDto from(Notification n) {
            return new NotificationDto(n.getId(), n.getType(), n.getTitle(), n.getBody(), n.getLink(),
                    n.getCreatedAt(), n.getReadAt());
        }
    }

    public record UnreadCountDto(long count) {
    }
}
