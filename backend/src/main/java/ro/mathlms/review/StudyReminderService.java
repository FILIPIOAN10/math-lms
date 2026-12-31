package ro.mathlms.review;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.content.RoCount;
import ro.mathlms.notification.NotificationService;
import ro.mathlms.notification.NotificationType;
import ro.mathlms.review.ReviewDtos.ReviewStatusDto;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.List;

/** The daily reminder to review, at the time the student chose ({@link User#getStudyReminderAt()}, Bucharest time). */
@Service
public class StudyReminderService {

    /** How long after its time a reminder still goes: longer than the job's step, so a late or missed tick loses none. */
    static final Duration WINDOW = Duration.ofMinutes(15);

    private final UserRepository users;
    private final ReviewService reviews;
    private final NotificationService notifications;
    private final Clock clock;

    public StudyReminderService(UserRepository users, ReviewService reviews, NotificationService notifications, Clock clock) {
        this.users = users;
        this.reviews = reviews;
        this.notifications = notifications;
        this.clock = clock;
    }

    /** The active students whose time came in the last {@link #WINDOW} and who had no reminder today. */
    @Transactional(readOnly = true)
    public List<Long> dueNow() {
        LocalDateTime now = now();
        LocalDateTime since = now.minus(WINDOW);
        // Just after midnight only today's times count: "diseară" of the day before is over
        LocalTime from = since.toLocalDate().equals(now.toLocalDate()) ? since.toLocalTime() : LocalTime.MIN;
        return users.findStudyRemindersDue(from, now.toLocalTime(), now.toLocalDate());
    }

    /**
     * Takes today's reminder and rings, unless they already reviewed today or have nothing to review. Of two servers
     * (or two ticks) only one takes it: the other's update changes no row. Returns whether it rang.
     */
    @Transactional
    public boolean remind(Long studentId) {
        LocalDate today = now().toLocalDate();
        if (users.claimStudyReminder(studentId, today) == 0) {
            return false;
        }
        ReviewStatusDto status = reviews.status(studentId);
        if (status.doneToday() > 0 || status.remainingToday() == 0) {
            return false;
        }
        String body = status.streak() > 0
                ? "Îți pierzi seria de " + RoCount.of(status.streak(), "zi", "zile") + " diseară."
                : "Recapitularea de azi: " + RoCount.of(status.remainingToday(), "întrebare", "întrebări") + ".";
        notifications.notify(users.findById(studentId).orElseThrow(), NotificationType.STUDY_REMINDER,
                "E timpul să exersezi", body, "/review");
        return true;
    }

    private LocalDateTime now() {
        return LocalDateTime.ofInstant(clock.instant(), ReviewService.ZONE);
    }
}
