package ro.mathlms.auth;

import org.junit.jupiter.api.Test;
import org.springframework.mail.MailSendException;
import ro.mathlms.outbox.OutboxEventTypes;
import ro.mathlms.outbox.OutboxPayloadCodec;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/** The "your account was approved" email: to an active account only; a mail failure throws so the outbox retries. */
class AccountApprovedEmailHandlerTest {

    private final OutboxPayloadCodec codec = new OutboxPayloadCodec();
    private final UserRepository users = mock(UserRepository.class);
    private final EmailService email = mock(EmailService.class);
    private final AccountApprovedEmailHandler handler = new AccountApprovedEmailHandler(codec, users, email);
    private final String payload = codec.serialize(new AccountApprovedPayload(7L));

    private User waiting() {
        User user = User.registerLocal("dan@scoala.ro", "Dan Ilie", "hash", Role.STUDENT);
        user.verifyEmail();
        when(users.findById(7L)).thenReturn(Optional.of(user));
        return user;
    }

    @Test
    void anApprovedAccountIsTold() {
        waiting().approve(Role.STUDENT);

        handler.handle(payload);

        assertThat(handler.eventType()).isEqualTo(OutboxEventTypes.ACCOUNT_APPROVED_EMAIL);
        verify(email).sendAccountApprovedEmail("dan@scoala.ro");
    }

    @Test
    void anAccountThatIsNotActiveOrIsGoneGetsNothing() {
        waiting().reject();
        handler.handle(payload);

        when(users.findById(7L)).thenReturn(Optional.empty());
        handler.handle(payload);

        verifyNoInteractions(email);
    }

    @Test
    void aMailFailureIsThrownSoTheOutboxTriesAgain() {
        waiting().approve(Role.STUDENT);
        doThrow(new MailSendException("relay down")).when(email).sendAccountApprovedEmail("dan@scoala.ro");

        assertThatThrownBy(() -> handler.handle(payload)).isInstanceOf(MailSendException.class);
    }
}
