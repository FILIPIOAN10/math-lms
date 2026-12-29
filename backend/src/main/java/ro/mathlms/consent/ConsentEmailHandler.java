package ro.mathlms.consent;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import ro.mathlms.auth.EmailService;
import ro.mathlms.outbox.OutboxEventTypes;
import ro.mathlms.outbox.OutboxHandler;
import ro.mathlms.outbox.OutboxPayloadCodec;
import ro.mathlms.user.ConsentState;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

/**
 * Sends the emails about a student's agreement (see {@link ConsentEmailPayload.Kind}). Skipped when it is no longer
 * true: the account erased, the address changed, another answer given since. A mail failure throws, so it is retried.
 */
@Component
public class ConsentEmailHandler implements OutboxHandler {

    private static final Logger log = LoggerFactory.getLogger(ConsentEmailHandler.class);

    private final OutboxPayloadCodec codec;
    private final UserRepository users;
    private final StudentConsentRepository consents;
    private final StudentClasses classes;
    private final EmailService emailService;

    public ConsentEmailHandler(OutboxPayloadCodec codec, UserRepository users, StudentConsentRepository consents,
                               StudentClasses classes, EmailService emailService) {
        this.codec = codec;
        this.users = users;
        this.consents = consents;
        this.classes = classes;
        this.emailService = emailService;
    }

    @Override
    public String eventType() {
        return OutboxEventTypes.CONSENT_EMAIL;
    }

    @Override
    public void handle(String payload) {
        ConsentEmailPayload event = codec.deserialize(payload, ConsentEmailPayload.class);
        User student = users.findById(event.studentId()).orElse(null);
        StudentConsent consent = consents.findById(event.studentId()).orElse(null);
        if (student == null || student.isErased() || consent == null || !stillTrue(event, student, consent)) {
            log.info("Consent email {} for student {} skipped: replaced since", event.kind(), event.studentId());
            return;
        }
        switch (event.kind()) {
            case REQUEST -> emailService.sendConsentRequest(consent.getParentEmail(), student.getFullName(),
                    classes.namesOf(student.getId()), consent.getLinkCode());
            case CONFIRMATION -> emailService.sendConsentConfirmation(consent.getParentEmail(), student.getFullName(),
                    consent.getLinkCode(), student.getConsentState() == ConsentState.TO_CONFIRM);
            case WITHDRAWN -> emailService.sendConsentWithdrawn(consent.getParentEmail(), student.getFullName(),
                    consent.getLinkCode());
            case OPENED -> emailService.sendConsentGiven(student.getEmail(), student.getFullName());
        }
    }

    private static boolean stillTrue(ConsentEmailPayload event, User student, StudentConsent consent) {
        boolean sameAnswer = event.at().equals(consent.getAnsweredAt());
        boolean given = student.getConsentState() == ConsentState.GIVEN && sameAnswer;
        boolean hasLink = consent.getParentEmail() != null && consent.getLinkCode() != null;
        return switch (event.kind()) {
            case REQUEST -> student.getConsentState() == ConsentState.WAITING && consent.getParentEmail() != null
                    && event.at().equals(consent.getSentAt());
            case CONFIRMATION -> hasLink && (given || student.getConsentState() == ConsentState.TO_CONFIRM && sameAnswer);
            case WITHDRAWN -> student.getConsentState() == ConsentState.WITHDRAWN && sameAnswer && hasLink;
            case OPENED -> given;
        };
    }
}
