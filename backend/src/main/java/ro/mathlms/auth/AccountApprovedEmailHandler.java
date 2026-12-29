package ro.mathlms.auth;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import ro.mathlms.outbox.OutboxEventTypes;
import ro.mathlms.outbox.OutboxHandler;
import ro.mathlms.outbox.OutboxPayloadCodec;
import ro.mathlms.user.AccountStatus;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

/**
 * Tells a newcomer that an admin approved their account, so they need not keep trying to sign in. A student still
 * without the agreement for the account gets it too: signing in is where they are asked for it. Skipped when the account
 * was erased or closed meanwhile; a mail failure throws, so the dispatcher backs off and retries.
 */
@Component
public class AccountApprovedEmailHandler implements OutboxHandler {

    private static final Logger log = LoggerFactory.getLogger(AccountApprovedEmailHandler.class);

    private final OutboxPayloadCodec codec;
    private final UserRepository userRepository;
    private final EmailService emailService;

    public AccountApprovedEmailHandler(OutboxPayloadCodec codec, UserRepository userRepository, EmailService emailService) {
        this.codec = codec;
        this.userRepository = userRepository;
        this.emailService = emailService;
    }

    @Override
    public String eventType() {
        return OutboxEventTypes.ACCOUNT_APPROVED_EMAIL;
    }

    @Override
    public void handle(String payload) {
        AccountApprovedPayload event = codec.deserialize(payload, AccountApprovedPayload.class);
        User user = userRepository.findById(event.userId()).orElse(null);
        if (user == null || user.isErased() || user.getStatus() != AccountStatus.ACTIVE) {
            log.info("Approval email for user {} skipped: not an active account", event.userId());
            return;
        }
        emailService.sendAccountApprovedEmail(user.getEmail());
    }
}
