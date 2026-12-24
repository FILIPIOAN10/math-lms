package ro.mathlms.announcement;

import org.springframework.stereotype.Component;
import ro.mathlms.auth.EmailService;
import ro.mathlms.outbox.OutboxEventTypes;
import ro.mathlms.outbox.OutboxHandler;
import ro.mathlms.outbox.OutboxPayloadCodec;
import ro.mathlms.user.ConsentPolicy;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

/**
 * Sends one announcement email (like WeeklyDigestEmailHandler): skipped when the announcement was deleted meanwhile or
 * the reader is gone, erased or a student without the agreement (V127); a mail failure throws so the dispatcher retries.
 */
@Component
public class AnnouncementEmailHandler implements OutboxHandler {

    private final OutboxPayloadCodec codec;
    private final AnnouncementService announcements;
    private final UserRepository users;
    private final EmailService emailService;
    private final ConsentPolicy consentPolicy;

    public AnnouncementEmailHandler(OutboxPayloadCodec codec, AnnouncementService announcements, UserRepository users,
                                    EmailService emailService, ConsentPolicy consentPolicy) {
        this.codec = codec;
        this.announcements = announcements;
        this.users = users;
        this.emailService = emailService;
        this.consentPolicy = consentPolicy;
    }

    @Override
    public String eventType() {
        return OutboxEventTypes.ANNOUNCEMENT_EMAIL;
    }

    @Override
    public void handle(String payload) {
        AnnouncementEmailPayload event = codec.deserialize(payload, AnnouncementEmailPayload.class);
        User to = users.findById(event.userId()).orElse(null);
        var announcement = announcements.one(event.announcementId()).orElse(null);
        if (to == null || to.isErased() || consentPolicy.stops(to) || announcement == null) {
            return;
        }
        emailService.sendAnnouncement(to.getEmail(), announcement.className(), announcement.authorName(),
                announcement.body());
    }
}
