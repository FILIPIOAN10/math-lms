package ro.mathlms.notification;

import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import ro.mathlms.notification.NotificationDtos.NotificationDto;
import ro.mathlms.notification.NotificationDtos.UnreadCountDto;

import java.util.List;

/** The bell, for every signed-in, active account (any role): always the caller's own notifications. */
@RestController
@RequestMapping("/api/notifications")
public class NotificationController {

    private final NotificationService service;

    public NotificationController(NotificationService service) {
        this.service = service;
    }

    @GetMapping
    public List<NotificationDto> latest(Authentication auth) {
        return service.latest(auth.getName());
    }

    @GetMapping("/unread-count")
    public UnreadCountDto unreadCount(Authentication auth) {
        return new UnreadCountDto(service.unreadCount(auth.getName()));
    }

    /** 404 for someone else's notification, the same as for a missing one. */
    @PostMapping("/{id}/read")
    public ResponseEntity<Void> markRead(@PathVariable Long id, Authentication auth) {
        service.markRead(auth.getName(), id);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/read-all")
    public ResponseEntity<Void> markAllRead(Authentication auth) {
        service.markAllRead(auth.getName());
        return ResponseEntity.noContent().build();
    }
}
