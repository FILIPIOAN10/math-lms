package ro.mathlms.push;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import ro.mathlms.auth.UserNotFoundException;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.net.URI;
import java.time.Clock;
import java.time.Instant;
import java.util.List;

@Service
public class PushSubscriptionService {
    private final PushSubscriptionRepository subscriptions;
    private final UserRepository users;
    private final Clock clock;

    public PushSubscriptionService(PushSubscriptionRepository subscriptions, UserRepository users, Clock clock) {
        this.subscriptions = subscriptions;
        this.users = users;
        this.clock = clock;
    }

    @Transactional
    public void subscribe(String email, String endpoint, String p256dh, String auth, String userAgent) {
        User user = users.findByEmail(email).orElseThrow(() -> new UserNotFoundException("Account not found"));
        validateEndpoint(endpoint);
        String agent = userAgent == null ? null : userAgent.substring(0, Math.min(200, userAgent.length()));
        PushSubscription existing = subscriptions.findByEndpoint(endpoint).orElse(null);
        if (existing == null) {
            subscriptions.save(new PushSubscription(user.getId(), endpoint, p256dh, auth, agent, clock.instant()));
        } else {
            // Endpoints are browser-owned. Re-login with a different account transfers this device.
            existing.transferTo(user.getId(), p256dh, auth, agent);
        }
    }

    @Transactional(readOnly = true)
    public List<DeviceDto> devices(String email) {
        Long userId = users.findByEmail(email).orElseThrow(() -> new UserNotFoundException("Account not found")).getId();
        return subscriptions.findAllByUserIdOrderByCreatedAtDesc(userId).stream()
                .map(s -> new DeviceDto(s.getId(), s.getUserAgent(), s.getCreatedAt(), s.getLastUsedAt())).toList();
    }

    @Transactional
    public void unsubscribe(String email, Long id) {
        Long userId = users.findByEmail(email).orElseThrow(() -> new UserNotFoundException("Account not found")).getId();
        PushSubscription subscription = subscriptions.findByIdAndUserId(id, userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        subscriptions.delete(subscription);
    }

    @Transactional
    public void unsubscribeEndpoint(String email, String endpoint) {
        Long userId = users.findByEmail(email).orElseThrow(() -> new UserNotFoundException("Account not found")).getId();
        subscriptions.findByEndpoint(endpoint).filter(s -> s.getUserId().equals(userId)).ifPresent(subscriptions::delete);
    }

    private static void validateEndpoint(String endpoint) {
        try {
            URI uri = URI.create(endpoint);
            String host = uri.getHost();
            boolean supportedHost = host != null && (host.equalsIgnoreCase("fcm.googleapis.com")
                    || host.equalsIgnoreCase("web.push.apple.com")
                    || host.toLowerCase().endsWith(".push.services.mozilla.com")
                    || host.toLowerCase().endsWith(".notify.windows.com"));
            if (!"https".equalsIgnoreCase(uri.getScheme()) || !supportedHost || uri.getUserInfo() != null
                    || (uri.getPort() != -1 && uri.getPort() != 443)) {
                throw new IllegalArgumentException("Unsupported web-push endpoint");
            }
        } catch (RuntimeException e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Pe acest dispozitiv notificările nu se pot trimite.");
        }
    }

    public record DeviceDto(Long id, String userAgent, Instant createdAt, Instant lastUsedAt) { }
}
