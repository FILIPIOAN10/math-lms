package ro.mathlms.notification;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import ro.mathlms.auth.UserNotFoundException;
import ro.mathlms.notification.NotificationDtos.NotificationDto;
import ro.mathlms.user.AccountStatus;
import ro.mathlms.user.ConsentPolicy;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;
import ro.mathlms.outbox.OutboxEventPublisher;
import ro.mathlms.outbox.OutboxEventTypes;
import ro.mathlms.push.NotificationPushPayload;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;

/**
 * The in-app bell. Services call {@link #notify} next to the action it reports, like the journal ({@code AuditLog}):
 * it joins the caller's transaction and refuses to run outside one ({@code MANDATORY}), so the action and its
 * notification commit or roll back together. A push-delivery event is placed in the outbox in the same transaction.
 * Erased accounts get nothing, nor does a student without the agreement (V127). Reading is per signed-in user; someone else's notification is a 404.
 */
@Service
public class NotificationService {

    /** Read notifications older than this are deleted by {@link #purgeExpired}. */
    static final Duration KEEP_READ = Duration.ofDays(60);
    /** Unread ones go too after this, so an account nobody opens does not collect them forever. */
    static final Duration KEEP_UNREAD = Duration.ofDays(180);

    private final NotificationRepository repository;
    private final UserRepository userRepository;
    private final Clock clock;
    private final OutboxEventPublisher outboxEventPublisher;
    private final ConsentPolicy consentPolicy;

    public NotificationService(NotificationRepository repository, UserRepository userRepository, Clock clock,
                               OutboxEventPublisher outboxEventPublisher, ConsentPolicy consentPolicy) {
        this.repository = repository;
        this.userRepository = userRepository;
        this.clock = clock;
        this.outboxEventPublisher = outboxEventPublisher;
        this.consentPolicy = consentPolicy;
    }

    // ---------------------------------------------------------------- writing (inside the caller's transaction)

    @Transactional(propagation = Propagation.MANDATORY)
    public void notify(User recipient, NotificationType type, String title, String body, String link) {
        if (recipient == null || recipient.getId() == null || recipient.isErased() || consentPolicy.stops(recipient)) {
            return;
        }
        Notification notification = repository.save(
                new Notification(recipient.getId(), type, title, body, link, clock.instant()));
        outboxEventPublisher.publish(OutboxEventTypes.PUSH_NOTIFICATION,
                new NotificationPushPayload(notification.getId()));
    }

    /** The same notification for each recipient; one named twice gets it once. */
    @Transactional(propagation = Propagation.MANDATORY)
    public void notifyMany(Collection<User> recipients, NotificationType type, String title, String body, String link) {
        Set<Long> seen = new HashSet<>();
        for (User recipient : recipients) {
            if (recipient != null && seen.add(recipient.getId())) {
                notify(recipient, type, title, body, link);
            }
        }
    }

    /** A new account is waiting for approval: every active admin's bell. Anything else (already active) is a no-op. */
    @Transactional(propagation = Propagation.MANDATORY)
    public void accountWaiting(User newcomer) {
        if (newcomer == null || newcomer.getStatus() != AccountStatus.PENDING_APPROVAL) {
            return;
        }
        String as = newcomer.getRequestedRole() == null ? "" : " (" + roleLabel(newcomer.getRequestedRole()) + ")";
        notifyMany(userRepository.findByRoleAndStatusAndErasedFalse(Role.ADMIN, AccountStatus.ACTIVE),
                NotificationType.ACCOUNT_PENDING, "Cont nou de aprobat",
                newcomer.getFullName() + as + " așteaptă aprobarea.", "/admin/students");
    }

    private static String roleLabel(Role role) {
        return switch (role) {
            case ADMIN -> "administrator";
            case TEACHER -> "profesor";
            case STUDENT -> "elev";
            case PARENT -> "părinte";
            case PRINCIPAL -> "director";
        };
    }

    // ---------------------------------------------------------------- reading (the signed-in user)

    @Transactional(readOnly = true)
    public List<NotificationDto> latest(String email) {
        return repository.findTop30ByUserIdOrderByCreatedAtDescIdDesc(userId(email)).stream()
                .map(NotificationDto::from).toList();
    }

    @Transactional(readOnly = true)
    public long unreadCount(String email) {
        return repository.countByUserIdAndReadAtIsNull(userId(email));
    }

    @Transactional
    public void markRead(String email, Long id) {
        Notification notification = repository.findByIdAndUserId(id, userId(email))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        notification.markRead(clock.instant());
    }

    @Transactional
    public void markAllRead(String email) {
        repository.markAllRead(userId(email), clock.instant());
    }

    /** Every notification of the account, newest first - the GDPR export's copy. */
    @Transactional(readOnly = true)
    public List<NotificationDto> allOf(Long userId) {
        return repository.findByUserIdOrderByCreatedAtDescIdDesc(userId).stream().map(NotificationDto::from).toList();
    }

    /** Deletes read notifications older than {@link #KEEP_READ} and unread ones older than {@link #KEEP_UNREAD}. Returns how many went. */
    @Transactional
    public int purgeExpired() {
        Instant now = clock.instant();
        return repository.deleteExpired(now.minus(KEEP_READ), now.minus(KEEP_UNREAD));
    }

    private Long userId(String email) {
        return userRepository.findByEmail(Objects.requireNonNull(email)).map(User::getId)
                .orElseThrow(() -> new UserNotFoundException("No account for " + email));
    }
}
