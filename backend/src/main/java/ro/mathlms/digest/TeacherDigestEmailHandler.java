package ro.mathlms.digest;

import org.springframework.stereotype.Component;
import ro.mathlms.auth.EmailService;
import ro.mathlms.auth.UnsubscribeLinks;
import ro.mathlms.outbox.OutboxEventTypes;
import ro.mathlms.outbox.OutboxHandler;
import ro.mathlms.outbox.OutboxPayloadCodec;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

/**
 * Sends one teacher's Monday email, like {@link WeeklyDigestEmailHandler}: skipped when the summary or the account is gone
 * or the emails were switched off meanwhile; a mail failure throws so the dispatcher retries. Only numbers: the students
 * are named in the app, not in a mailbox.
 */
@Component
public class TeacherDigestEmailHandler implements OutboxHandler {

    private final OutboxPayloadCodec codec;
    private final TeacherDigestService digests;
    private final UserRepository userRepository;
    private final EmailService emailService;
    private final UnsubscribeLinks unsubscribeLinks;

    public TeacherDigestEmailHandler(OutboxPayloadCodec codec, TeacherDigestService digests, UserRepository userRepository,
                                     EmailService emailService, UnsubscribeLinks unsubscribeLinks) {
        this.codec = codec;
        this.digests = digests;
        this.userRepository = userRepository;
        this.emailService = emailService;
        this.unsubscribeLinks = unsubscribeLinks;
    }

    @Override
    public String eventType() {
        return OutboxEventTypes.TEACHER_DIGEST_EMAIL;
    }

    @Override
    public void handle(String payload) {
        TeacherDigestPayload event = codec.deserialize(payload, TeacherDigestPayload.class);
        User teacher = userRepository.findById(event.teacherId()).orElse(null);
        TeacherDigestDto digest = digests.of(event.teacherId(), event.weekStart()).orElse(null);
        if (teacher == null || teacher.isErased() || !teacher.isWeeklyDigestEnabled() || digest == null
                || digest.classes().isEmpty()) {
            return;
        }
        emailService.sendWeeklyDigest(teacher.getEmail(),
                "Săptămâna trecută la clasele tale (" + DigestText.week(digest.weekStart(), digest.weekEnd()) + ")",
                DigestText.teacherLines(digest), "/", unsubscribeLinks.tokenFor(teacher.getEmail()));
    }
}
