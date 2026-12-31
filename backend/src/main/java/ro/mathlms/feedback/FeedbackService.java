package ro.mathlms.feedback;

import org.springframework.data.domain.Limit;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.feedback.FeedbackDtos.FeedbackDto;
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

    private final FeedbackRepository repository;
    private final UserRepository users;
    private final Clock clock;

    public FeedbackService(FeedbackRepository repository, UserRepository users, Clock clock) {
        this.repository = repository;
        this.users = users;
        this.clock = clock;
    }

    @Transactional
    public void send(String email, String message, String page, String userAgent) {
        User author = users.findByEmail(email).orElseThrow();
        repository.save(new Feedback(author, message, withoutQuery(page), userAgent, clock.instant()));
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

    /** The links from emails carry their code after the ? or #: it is nobody's business here. */
    private static String withoutQuery(String page) {
        return page == null ? null : page.split("[?#]", 2)[0];
    }
}
