package ro.mathlms.announcement;

/** One announcement email to one reader (outbox ANNOUNCEMENT_EMAIL). */
public record AnnouncementEmailPayload(Long announcementId, Long userId) {
}
