package ro.mathlms.announcement;

import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import ro.mathlms.auth.EmailService;
import ro.mathlms.outbox.OutboxEventTypes;
import ro.mathlms.outbox.OutboxPayloadCodec;
import ro.mathlms.user.ConsentPolicy;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.time.Instant;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/**
 * One announcement email to one reader: sent with the class, author and text; skipped when the announcement was
 * deleted meanwhile or the reader is gone or erased; a mail failure throws so the outbox retries.
 */
class AnnouncementEmailHandlerTest {

    private final OutboxPayloadCodec codec = new OutboxPayloadCodec();
    private final AnnouncementService announcements = mock(AnnouncementService.class);
    private final UserRepository users = mock(UserRepository.class);
    private final EmailService email = mock(EmailService.class);
    private final AnnouncementEmailHandler handler = new AnnouncementEmailHandler(codec, announcements, users, email,
            new ConsentPolicy(false));

    private final User ana = withId(new User("ana@scoala.ro", "Ana Pop", Role.STUDENT), 2L);
    private final AnnouncementDtos.AnnouncementDto announcement = new AnnouncementDtos.AnnouncementDto(7L, 5L,
            "Clasa a 8-a A", "Prof. Ionescu", "Mâine avem test la fracții.", false, null, null, Instant.now(), false);

    private static <T> T withId(T entity, long id) {
        ReflectionTestUtils.setField(entity, "id", id);
        return entity;
    }

    private String payload() {
        return codec.serialize(new AnnouncementEmailPayload(7L, 2L));
    }

    @Test
    void handlesTheAnnouncementEventType() {
        assertThat(handler.eventType()).isEqualTo(OutboxEventTypes.ANNOUNCEMENT_EMAIL);
    }

    @Test
    void theReaderGetsTheAnnouncementOncePerEvent() {
        when(users.findById(2L)).thenReturn(Optional.of(ana));
        when(announcements.one(7L)).thenReturn(Optional.of(announcement));

        handler.handle(payload());

        verify(email, times(1)).sendAnnouncement("ana@scoala.ro", "Clasa a 8-a A", "Prof. Ionescu",
                "Mâine avem test la fracții.");
    }

    @Test
    void aStudentWithoutTheAgreementForTheirAccountGetsNothing() {
        when(users.findById(2L)).thenReturn(Optional.of(ana));
        when(announcements.one(7L)).thenReturn(Optional.of(announcement));

        new AnnouncementEmailHandler(codec, announcements, users, email, new ConsentPolicy(true)).handle(payload());

        verifyNoInteractions(email);
    }

    @Test
    void aDeletedAnnouncementSendsNothing() {
        when(users.findById(2L)).thenReturn(Optional.of(ana));
        when(announcements.one(7L)).thenReturn(Optional.empty());

        handler.handle(payload());

        verifyNoInteractions(email);
    }

    @Test
    void aGoneOrErasedReaderGetsNothing() {
        when(announcements.one(7L)).thenReturn(Optional.of(announcement));
        when(users.findById(2L)).thenReturn(Optional.empty());
        handler.handle(payload());

        ana.erase("anon@x", "Anonim");
        when(users.findById(2L)).thenReturn(Optional.of(ana));
        handler.handle(payload());

        verifyNoInteractions(email);
    }

    @Test
    void aMailFailureThrowsSoTheOutboxRetries() {
        when(users.findById(2L)).thenReturn(Optional.of(ana));
        when(announcements.one(7L)).thenReturn(Optional.of(announcement));
        doThrow(new IllegalStateException("smtp down")).when(email)
                .sendAnnouncement(anyString(), anyString(), anyString(), anyString());

        assertThatThrownBy(() -> handler.handle(payload())).hasMessageContaining("smtp down");
    }
}
