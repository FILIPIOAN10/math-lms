package ro.mathlms.messaging;

import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import ro.mathlms.common.RecordingErasure;
import ro.mathlms.notification.NotificationRepository;
import ro.mathlms.storage.StorageProperties;

import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class MessagingPersonalDataTest {

    private final ConversationRepository conversations = mock(ConversationRepository.class);
    private final MessageRepository messages = mock(MessageRepository.class);
    private final NotificationRepository bell = mock(NotificationRepository.class);

    @Test
    void erasingDeletesTheConversationsAndListsTheirPicturesInTheMessageFolder() {
        Conversation conversation = new Conversation(2L, 6L, 6L, null, null, null, Instant.now());
        ReflectionTestUtils.setField(conversation, "id", 40L);
        Message message = new Message(40L, 6L, "uite", Instant.now());
        message.setImages(new String[] {"poza.jpg"});
        when(conversations.findAllByParticipantOrSubjectStudent(6L)).thenReturn(List.of(conversation));
        when(messages.findAllByConversationIdInOrderByCreatedAtAscIdAsc(List.of(40L))).thenReturn(List.of(message));
        RecordingErasure erasure = new RecordingErasure(6L);

        new MessagingPersonalData()
                .messagingErasure(conversations, messages, bell, new StorageProperties("quiz-photos", null, null, "messages", null))
                .erase(erasure);

        assertThat(erasure.listedForDeletion("messages")).containsExactly("poza.jpg");
        assertThat(erasure.listedForDeletion("quiz-photos")).isEmpty();
        verify(conversations).deleteAll(List.of(conversation));
        verify(bell).deleteByLinkIn(List.of("/mesaje/40"));
    }
}
