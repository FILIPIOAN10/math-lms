package ro.mathlms.push;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;

import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class PushSubscriptionServiceTest {
    @Mock PushSubscriptionRepository subscriptions;
    @Mock UserRepository users;

    @Test
    void existingEndpointMovesToTheCurrentlySignedInAccount() {
        User user = new User("new@example.com", "Utilizator Nou", Role.STUDENT);
        ReflectionTestUtils.setField(user, "id", 12L);
        PushSubscription existing = org.mockito.Mockito.mock(PushSubscription.class);
        String endpoint = "https://fcm.googleapis.com/fcm/send/token";
        when(users.findByEmail(user.getEmail())).thenReturn(Optional.of(user));
        when(subscriptions.findByEndpoint(endpoint)).thenReturn(Optional.of(existing));
        PushSubscriptionService service = new PushSubscriptionService(subscriptions, users,
                Clock.fixed(Instant.parse("2026-12-03T12:00:00Z"), ZoneOffset.UTC));

        service.subscribe(user.getEmail(), endpoint, "p256dh", "auth", "Chrome");

        verify(existing).transferTo(12L, "p256dh", "auth", "Chrome");
    }
}
