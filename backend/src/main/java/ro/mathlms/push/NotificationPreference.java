package ro.mathlms.push;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import ro.mathlms.notification.NotificationType;

@Entity
@Table(name = "notification_preferences")
@IdClass(NotificationPreferenceId.class)
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class NotificationPreference {
    @Id
    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Id
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 40)
    private NotificationType type;

    @Column(name = "push_enabled", nullable = false)
    private boolean pushEnabled;

    public NotificationPreference(Long userId, NotificationType type, boolean pushEnabled) {
        this.userId = userId;
        this.type = type;
        this.pushEnabled = pushEnabled;
    }

    public void setPushEnabled(boolean enabled) { this.pushEnabled = enabled; }
}
