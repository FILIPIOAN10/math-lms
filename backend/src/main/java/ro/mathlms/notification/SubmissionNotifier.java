package ro.mathlms.notification;

import org.springframework.stereotype.Component;
import ro.mathlms.quiz.ItemResponse;
import ro.mathlms.quiz.QuizAttempt;
import ro.mathlms.quiz.QuizAttemptStatus;
import ro.mathlms.quiz.QuizItem;
import ro.mathlms.quiz.SubmissionListener;
import ro.mathlms.user.AccountStatus;
import ro.mathlms.user.Role;
import ro.mathlms.user.UserRepository;

import java.util.List;
import java.util.Map;

/**
 * A test paper handed in and waiting for grading rings the bell of the teacher who owns the test (every active admin
 * for a test nobody owns). Told inside the hand-in transaction. A paper the server graded itself (only multiple
 * choice) has nothing to grade, so it rings nothing here - the student's "result ready" covers it.
 */
@Component
public class SubmissionNotifier implements SubmissionListener {

    private final NotificationService notifications;
    private final UserRepository userRepository;

    public SubmissionNotifier(NotificationService notifications, UserRepository userRepository) {
        this.notifications = notifications;
        this.userRepository = userRepository;
    }

    @Override
    public void submitted(QuizAttempt attempt, List<QuizItem> items, Map<Long, ItemResponse> responsesByItem) {
        if (attempt.getStatus() != QuizAttemptStatus.SUBMITTED) {
            return;
        }
        String title = "Lucrare predată: " + attempt.getStudent().getFullName();
        String body = "„" + attempt.getQuiz().getTitle() + "” așteaptă corectarea.";
        String link = "/admin/grading?attempt=" + attempt.getId();
        Long teacherId = attempt.getQuiz().getTeacherId();
        if (teacherId != null) {
            userRepository.findById(teacherId).ifPresent(teacher ->
                    notifications.notify(teacher, NotificationType.SUBMISSION_RECEIVED, title, body, link));
        } else {
            notifications.notifyMany(userRepository.findByRoleAndStatusAndErasedFalse(Role.ADMIN, AccountStatus.ACTIVE),
                    NotificationType.SUBMISSION_RECEIVED, title, body, link);
        }
    }
}
