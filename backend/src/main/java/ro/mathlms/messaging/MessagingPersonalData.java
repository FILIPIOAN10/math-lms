package ro.mathlms.messaging;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import ro.mathlms.common.ErasureStep;
import ro.mathlms.common.ExportSection;
import ro.mathlms.notification.NotificationRepository;
import ro.mathlms.storage.StorageProperties;

import java.util.Arrays;
import java.util.List;
import java.util.Objects;

/** What {@code messaging} holds about a person, for the GDPR endpoints. */
@Configuration(proxyBeanMethods = false)
public class MessagingPersonalData {

    @Bean
    @Order(130)
    public ExportSection messagingExport(ConversationRepository conversations, MessageRepository messages,
                                         StorageProperties storage) {
        return (userId, archive) -> {
            List<ExportedConversation> own = conversations.findAllByParticipantOrSubjectStudent(userId).stream()
                    .map(conversation -> exported(conversation, messages))
                    .toList();
            archive.put("conversations", own);
            own.forEach(conversation -> conversation.messages().forEach(message -> message.imageFiles()
                    .forEach(key -> archive.attach("messages/" + key, storage.messageImagesDir(), key))));
        };
    }

    @Bean
    @Order(150)
    public ErasureStep messagingErasure(ConversationRepository conversations, MessageRepository messages,
                                        NotificationRepository bell, StorageProperties storage) {
        return erasure -> {
            List<Conversation> own = conversations.findAllByParticipantOrSubjectStudent(erasure.userId());
            if (!own.isEmpty()) {
                List<String> images = messages.findAllByConversationIdInOrderByCreatedAtAscIdAsc(
                                own.stream().map(Conversation::getId).toList()).stream()
                        .flatMap(message -> Arrays.stream(message.getImages())).distinct().toList();
                // The other side's bell quotes the start of each message
                bell.deleteByLinkIn(own.stream().map(conversation -> "/mesaje/" + conversation.getId()).toList());
                conversations.deleteAll(own); // messages and reads cascade in Postgres
                erasure.deleteFilesAfterCommit(storage.messageImagesDir(), images);
            }
        };
    }

    private static ExportedConversation exported(Conversation conversation, MessageRepository messages) {
        List<ExportedMessage> entries = messages
                .findAllByConversationIdInOrderByCreatedAtAscIdAsc(List.of(conversation.getId())).stream()
                .map(MessagingPersonalData::exported)
                .toList();
        return new ExportedConversation(conversation.getId(), conversation.getTeacherId(), conversation.getOtherId(),
                conversation.getStudentId(), conversation.getAttemptId(), conversation.getItemId(),
                conversation.getSubject(), conversation.getCreatedAt().toString(),
                Objects.toString(conversation.getResolvedAt(), null), entries);
    }

    private static ExportedMessage exported(Message message) {
        boolean deleted = message.getDeletedAt() != null;
        List<String> imageFiles = deleted ? List.of() : Arrays.asList(message.getImages());
        return new ExportedMessage(message.getId(), message.getSenderId(), deleted ? "Mesaj șters" : message.getBody(),
                imageFiles, message.getCreatedAt().toString(), Objects.toString(message.getDeletedAt(), null));
    }

    /** One private conversation and its messages; the pictures attached to them are in the ZIP under messages/. */
    record ExportedConversation(long id, Long teacherId, Long otherId, Long studentId, Long attemptId, Long itemId,
                                String subject, String createdAt, String resolvedAt, List<ExportedMessage> messages) {
    }

    record ExportedMessage(long id, long senderId, String body, List<String> imageFiles, String createdAt,
                           String deletedAt) {
    }
}
