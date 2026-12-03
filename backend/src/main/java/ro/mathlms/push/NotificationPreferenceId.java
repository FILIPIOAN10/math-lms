package ro.mathlms.push;

import ro.mathlms.notification.NotificationType;

import java.io.Serializable;
import java.util.Objects;

public class NotificationPreferenceId implements Serializable {
    private Long userId;
    private NotificationType type;

    public NotificationPreferenceId() { }

    public NotificationPreferenceId(Long userId, NotificationType type) {
        this.userId = userId;
        this.type = type;
    }

    @Override public boolean equals(Object other) {
        if (this == other) return true;
        if (!(other instanceof NotificationPreferenceId that)) return false;
        return Objects.equals(userId, that.userId) && type == that.type;
    }

    @Override public int hashCode() { return Objects.hash(userId, type); }
}
