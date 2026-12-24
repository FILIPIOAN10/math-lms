package ro.mathlms.digest;

import org.springframework.stereotype.Component;
import ro.mathlms.auth.EmailService;
import ro.mathlms.auth.UnsubscribeLinks;
import ro.mathlms.outbox.OutboxEventTypes;
import ro.mathlms.outbox.OutboxHandler;
import ro.mathlms.outbox.OutboxPayloadCodec;
import ro.mathlms.user.ConsentPolicy;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

/**
 * Sends one weekly-summary email (like ResultReadyEmailHandler): skipped when the summary or the recipient is gone,
 * erased, or switched the emails off meanwhile, or the student's account has no agreement any more (V127); a mail
 * failure throws so the dispatcher retries.
 */
@Component
public class WeeklyDigestEmailHandler implements OutboxHandler {

    private final OutboxPayloadCodec codec;
    private final WeeklyDigestService digests;
    private final UserRepository userRepository;
    private final EmailService emailService;
    private final UnsubscribeLinks unsubscribeLinks;
    private final ConsentPolicy consentPolicy;

    public WeeklyDigestEmailHandler(OutboxPayloadCodec codec, WeeklyDigestService digests, UserRepository userRepository,
                                    EmailService emailService, UnsubscribeLinks unsubscribeLinks,
                                    ConsentPolicy consentPolicy) {
        this.codec = codec;
        this.digests = digests;
        this.userRepository = userRepository;
        this.emailService = emailService;
        this.unsubscribeLinks = unsubscribeLinks;
        this.consentPolicy = consentPolicy;
    }

    @Override
    public String eventType() {
        return OutboxEventTypes.WEEKLY_DIGEST_EMAIL;
    }

    @Override
    public void handle(String payload) {
        WeeklyDigestPayload event = codec.deserialize(payload, WeeklyDigestPayload.class);
        User student = userRepository.findById(event.studentId()).orElse(null);
        WeeklyDigestDto digest = digests.of(event.studentId(), event.weekStart()).orElse(null);
        if (student == null || student.isErased() || consentPolicy.stops(student) || digest == null) {
            return;
        }
        boolean forParent = event.audience() == WeeklyDigestPayload.Audience.PARENT;
        User to = forParent ? student.getParent() : student;
        if (to == null || to.isErased() || !to.isWeeklyDigestEnabled()) {
            return;
        }
        String subject = forParent ? "Săptămâna lui " + student.getFullName() + " (" + DigestText.week(digest) + ")"
                : "Săptămâna ta la mate (" + DigestText.week(digest) + ")";
        String page = forParent ? "/parent/children/" + student.getId() + "/saptamana" : "/saptamana";
        emailService.sendWeeklyDigest(to.getEmail(), subject, DigestText.lines(digest, forParent), page,
                unsubscribeLinks.tokenFor(to.getEmail()));
    }
}
