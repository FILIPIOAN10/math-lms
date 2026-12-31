package ro.mathlms.quiz;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import ro.mathlms.notification.NotificationService;
import ro.mathlms.notification.NotificationType;
import ro.mathlms.outbox.OutboxEventPublisher;
import ro.mathlms.outbox.OutboxEventTypes;
import ro.mathlms.quiz.ResultReadyPayload.Audience;
import ro.mathlms.user.User;

import java.util.List;

/**
 * Tells the student - and, if an admin linked a parent, the parent - that an attempt became GRADED: always on their
 * in-app bell, and by email when {@code app.notifications.result-ready.enabled=true} (off by default, so dev and tests
 * never send mail by accident). Must be called inside the grading transaction: the bell rows and the outbox rows then
 * commit atomically with the grade (and vanish with a rollback).
 */
@Component
public class ResultNotifier {

    private final OutboxEventPublisher publisher;
    private final NotificationService notifications;
    private final QuizItemRepository itemRepository;
    private final boolean enabled;
    private final List<GradedListener> listeners;

    @org.springframework.beans.factory.annotation.Autowired
    public ResultNotifier(OutboxEventPublisher publisher, NotificationService notifications,
                          QuizItemRepository itemRepository,
                          @Value("${app.notifications.result-ready.enabled:false}") boolean enabled,
                          List<GradedListener> listeners) {
        this.publisher = publisher;
        this.notifications = notifications;
        this.itemRepository = itemRepository;
        this.enabled = enabled;
        this.listeners = List.copyOf(listeners);
    }

    /** Without other listeners (the unit tests). */
    public ResultNotifier(OutboxEventPublisher publisher, NotificationService notifications,
                          QuizItemRepository itemRepository, boolean enabled) {
        this(publisher, notifications, itemRepository, enabled, List.of());
    }

    public void resultGraded(QuizAttempt attempt) {
        ring(attempt);
        // The badges of a grade (perfect test, first mock, comeback): same transaction as the grade.
        listeners.forEach(listener -> listener.attemptGraded(attempt));
        if (!enabled || attempt.getStudent().isDemo()) {
            return;
        }
        publisher.publish(OutboxEventTypes.RESULT_READY_EMAIL, new ResultReadyPayload(attempt.getId(), Audience.STUDENT));
        if (attempt.getStudent().getParent() != null) {
            publisher.publish(OutboxEventTypes.RESULT_READY_EMAIL, new ResultReadyPayload(attempt.getId(), Audience.PARENT));
        }
    }

    private void ring(QuizAttempt attempt) {
        User student = attempt.getStudent();
        String quizTitle = attempt.getQuiz().getTitle();
        Long quizId = attempt.getQuiz().getId();
        int maxScore = quizId == null ? 0 : itemRepository.sumPointsByQuiz(List.of(quizId)).stream()
                .findFirst().map(total -> total.maxScore().intValue()).orElse(0);
        String points = (attempt.getScore() == null ? 0 : attempt.getScore()) + " p din " + maxScore;
        notifications.notify(student, NotificationType.RESULT_READY, "Nota e gata: " + quizTitle,
                "Ai primit " + points + ".", "/quizzes/attempts/" + attempt.getId() + "/result");
        User parent = student.getParent();
        if (parent != null) {
            notifications.notify(parent, NotificationType.RESULT_READY, student.getFullName() + " are nota la " + quizTitle,
                    points + ".", "/parent/children/" + student.getId() + "/attempts/" + attempt.getId());
        }
    }
}
