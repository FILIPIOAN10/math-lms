package ro.mathlms.consent;

import org.junit.jupiter.api.Test;
import ro.mathlms.audit.AuditLog;
import ro.mathlms.notification.NotificationService;
import ro.mathlms.outbox.OutboxEventPublisher;
import ro.mathlms.user.ConsentPolicy;
import ro.mathlms.user.UserRepository;

import java.time.Clock;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;

/** What needs no database; the rules themselves are in {@link ConsentIntegrationTest}. */
class ConsentServiceTest {

    @Test
    void whereTheAgreementIsNotAskedForNobodyIsListedAsMissingIt() {
        UserRepository users = mock(UserRepository.class);
        StudentConsentRepository consents = mock(StudentConsentRepository.class);
        ConsentService service = new ConsentService(users, consents, mock(StudentClasses.class),
                mock(NotificationService.class), mock(OutboxEventPublisher.class), mock(AuditLog.class),
                new ConsentPolicy(false), Clock.systemUTC());

        assertThat(service.list(null)).isEmpty();
        assertThat(service.list(Set.of(1L))).isEmpty();
        assertThat(service.children("mama@scoala.ro")).isEmpty();
        verifyNoInteractions(users, consents);
    }
}
