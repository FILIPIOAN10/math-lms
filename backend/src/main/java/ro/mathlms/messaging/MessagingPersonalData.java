package ro.mathlms.messaging;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import ro.mathlms.common.ErasureStep;
import ro.mathlms.storage.StorageProperties;

import java.util.Arrays;
import java.util.List;

/** What {@code messaging} holds about a person, for the GDPR endpoints. */
@Configuration(proxyBeanMethods = false)
public class MessagingPersonalData {

    @Bean
    @Order(150)
    public ErasureStep messagingErasure(ConversationRepository conversations, MessageRepository messages,
                                        StorageProperties storage) {
        return erasure -> {
            List<Conversation> own = conversations.findAllByParticipantOrSubjectStudent(erasure.userId());
            if (!own.isEmpty()) {
                List<String> images = messages.findAllByConversationIdInOrderByCreatedAtAscIdAsc(
                                own.stream().map(Conversation::getId).toList()).stream()
                        .flatMap(message -> Arrays.stream(message.getImages())).distinct().toList();
                conversations.deleteAll(own); // messages and reads cascade in Postgres
                erasure.deleteFilesAfterCommit(storage.messageImagesDir(), images);
            }
        };
    }
}
