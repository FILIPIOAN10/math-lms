package ro.mathlms.feedback;

import org.springframework.data.domain.Limit;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.feedback.FeedbackDtos.FeedbackDto;
import ro.mathlms.feedback.FeedbackDtos.MyFeedbackDto;
import ro.mathlms.notification.NotificationService;
import ro.mathlms.notification.NotificationType;
import ro.mathlms.user.AccountStatus;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.time.Clock;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;

/** „Spune-ne ce nu merge”: anyone writes from the page they are on, the admin reads and ticks off. */
@Service
public class FeedbackService {

    /** More than this unread is not read as a list any more; resolving some brings the older ones up. */
    private static final int SHOWN = 200;
    private static final int MINE_SHOWN = 20;

    private final FeedbackRepository repository;
    private final UserRepository users;
    private final NotificationService notifications;
    private final Clock clock;

    public FeedbackService(FeedbackRepository repository, UserRepository users, NotificationService notifications,
                           Clock clock) {
        this.notifications = notifications;
        this.repository = repository;
        this.users = users;
        this.clock = clock;
    }

    @Transactional
    public void send(String email, String message, String page, String userAgent) {
        User author = users.findByEmail(email).orElseThrow();
        repository.save(new Feedback(author, message, withoutQuery(page), userAgent, clock.instant()));
        // Neither the name nor the words: the message goes with its author's account, the bell's copy would stay.
        List<User> admins = users.findByRoleAndStatusAndErasedFalse(Role.ADMIN, AccountStatus.ACTIVE).stream()
                .filter(admin -> !admin.getId().equals(author.getId())).toList();
        notifications.notifyMany(admins, NotificationType.FEEDBACK_NEW, "Mesaj nou: ceva nu merge",
                "Cineva a scris din aplicație. Citește mesajul și răspunde-i.", "/admin/feedback");
    }

    /** Newest first; {@code status} null = all. */
    @Transactional(readOnly = true)
    public List<FeedbackDto> list(Feedback.Status status) {
        Set<Feedback.Status> wanted = status == null ? EnumSet.allOf(Feedback.Status.class) : EnumSet.of(status);
        return repository.findByStatusInOrderByIdDesc(wanted, Limit.of(SHOWN)).stream().map(FeedbackDto::from).toList();
    }

    @Transactional
    public FeedbackDto mark(Long id, Feedback.Status status) {
        Feedback feedback = repository.findById(id).orElseThrow(() -> new FeedbackNotFoundException(id));
        feedback.mark(status);
        return FeedbackDto.from(feedback);
    }

    /** Saves the answer and rings its author; without one any more (the account is gone) it is only saved. */
    @Transactional
    public FeedbackDto reply(Long id, String reply) {
        Feedback feedback = repository.findById(id).orElseThrow(() -> new FeedbackNotFoundException(id));
        feedback.answer(reply, clock.instant());
        notifications.notify(feedback.getUser(), NotificationType.FEEDBACK_REPLY, "Ai primit un răspuns la mesajul tău",
                feedback.getReply(), "/account#pareri");
        return FeedbackDto.from(feedback);
    }

    /** What this account sent, newest first. */
    @Transactional(readOnly = true)
    public List<MyFeedbackDto> mine(String email) {
        User author = users.findByEmail(email).orElseThrow();
        return repository.findByUserIdOrderById(author.getId()).reversed().stream().limit(MINE_SHOWN)
                .map(MyFeedbackDto::from).toList();
    }

    /** The links from emails carry their code after the ? or #: it is nobody's business here. */
    private static String withoutQuery(String page) {
        return page == null ? null : page.split("[?#]", 2)[0];
    }
}
