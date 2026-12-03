package ro.mathlms.messaging;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;

public final class MessagingDtos {
    private MessagingDtos() { }

    public record ConversationStartRequest(Long teacherId, Long otherId, Long studentId, Long attemptId, Long itemId,
                                           @Size(max = 200) String subject) { }
    public record SendMessageRequest(@NotNull @Size(max = 4000) String body) { }
    public record ContactDto(Long id, String fullName, String role, Long studentId, String officeHoursNote) { }
    public record ConversationDto(Long id, Long teacherId, Long otherId, Long studentId, Long attemptId, Long itemId,
                                  String subject, Instant resolvedAt, Instant lastMessageAt, String otherName,
                                  String preview, long unreadCount, boolean resolved, String questionText,
                                  Integer questionPoints, String officeHoursNote) { }
    public record MessageDto(Long id, Long senderId, String senderName, String body, List<String> images,
                             Instant createdAt, Instant deletedAt, boolean readByOther, boolean mine) { }
    public record MessagingSettings(boolean messagesFromParents, boolean parentsOfficeHoursOnly, String officeHoursNote) { }
    public record UnreadCount(long count) { }
}
