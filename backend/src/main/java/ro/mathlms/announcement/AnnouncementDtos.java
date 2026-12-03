package ro.mathlms.announcement;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.time.Instant;

/** 4.4: the shapes of the class announcements API. */
public final class AnnouncementDtos {

    private AnnouncementDtos() {
    }

    /** What the teacher writes. {@code sendEmail} queues an email to each reader too (only on create). */
    public record AnnouncementRequest(
            @NotBlank @Size(max = 4000) String body,
            boolean pinned,
            Boolean visibleToParents,
            Instant expiresAt,
            boolean sendEmail,
            Instant eventAt
    ) {
        public boolean parents() {
            return visibleToParents == null || visibleToParents;
        }
    }

    /** One announcement as its reader sees it. */
    public record AnnouncementDto(Long id, Long classId, String className, String authorName, String body,
                                  boolean pinned, Instant expiresAt, Instant eventAt, Instant createdAt, boolean read) {
    }

    /** One announcement as the teacher sees it: how many of its readers pressed "Am citit". */
    public record TeacherAnnouncementDto(Long id, String body, boolean pinned, boolean visibleToParents,
                                         Instant expiresAt, Instant eventAt, Instant createdAt, Instant updatedAt, boolean expired,
                                         int readCount, int audienceCount) {
    }
}
