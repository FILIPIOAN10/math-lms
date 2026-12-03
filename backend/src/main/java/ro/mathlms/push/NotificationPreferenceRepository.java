package ro.mathlms.push;

import org.springframework.data.jpa.repository.JpaRepository;
import ro.mathlms.notification.NotificationType;

import java.util.List;
import java.util.Optional;

public interface NotificationPreferenceRepository extends JpaRepository<NotificationPreference, NotificationPreferenceId> {
    List<NotificationPreference> findAllByUserId(Long userId);
    Optional<NotificationPreference> findByUserIdAndType(Long userId, NotificationType type);
    void deleteAllByUserId(Long userId);
}
