package ro.mathlms.messaging;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.notification.NotificationType;
import ro.mathlms.quiz.QuizAttempt;
import ro.mathlms.quiz.QuizAttemptRepository;
import ro.mathlms.quiz.QuizItem;
import ro.mathlms.quiz.QuizItemRepository;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.time.Clock;
import java.time.DayOfWeek;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.Collection;
import java.util.List;
import java.util.stream.Stream;

import static ro.mathlms.messaging.MessagingDtos.ConversationStartRequest;

/** All message authorization lives here. Unknown, unrelated and non-participant ids intentionally share a 404. */
@Service
public class MessagingAccess {
    private static final ZoneId BUCHAREST = ZoneId.of("Europe/Bucharest");
    private static final LocalTime WORK_START = LocalTime.of(8, 0);
    private static final LocalTime WORK_END = LocalTime.of(18, 0);

    private final UserRepository users;
    private final EnrollmentRepository enrollments;
    private final QuizAttemptRepository attempts;
    private final QuizItemRepository items;
    private final Clock clock;

    public MessagingAccess(UserRepository users, EnrollmentRepository enrollments, QuizAttemptRepository attempts,
                           QuizItemRepository items, Clock clock) {
        this.users = users;
        this.enrollments = enrollments;
        this.attempts = attempts;
        this.items = items;
        this.clock = clock;
    }

    public Target target(User actor, ConversationStartRequest request) {
        Long studentId = request.studentId();
        Long teacherId = request.teacherId();
        Long otherId;
        if (actor.getRole() == Role.STUDENT) {
            otherId = actor.getId();
            studentId = actor.getId();
        } else if (actor.getRole() == Role.PARENT) {
            otherId = actor.getId();
            if (studentId == null || users.findByIdAndParentId(studentId, actor.getId()).isEmpty()) notFound();
        } else if (isTeacher(actor.getRole())) {
            teacherId = actor.getId();
            otherId = request.otherId();
            if (otherId == null) notFound();
            User other = user(otherId);
            if (other.getRole() == Role.STUDENT) studentId = other.getId();
            if (other.getRole() == Role.PARENT && (studentId == null
                    || users.findByIdAndParentId(studentId, other.getId()).isEmpty())) notFound();
            if (other.getRole() != Role.STUDENT && other.getRole() != Role.PARENT) notFound();
        } else {
            notFound();
            return null;
        }

        Long attemptId = request.attemptId();
        Long itemId = request.itemId();
        if ((attemptId == null) != (itemId == null)) notFound();
        if (attemptId != null) {
            QuizAttempt attempt = attempts.findById(attemptId).orElse(null);
            QuizItem item = items.findById(itemId).orElse(null);
            if (attempt == null || item == null || !attempt.getStudent().getId().equals(studentId)
                    || !item.getQuiz().getId().equals(attempt.getQuiz().getId())) notFound();
            Long paperTeacher = attempt.getQuiz().getTeacherId();
            if (paperTeacher == null && attempt.getQuiz().getSchoolClass() != null) {
                paperTeacher = attempt.getQuiz().getSchoolClass().getTeacherId();
            }
            if (paperTeacher == null || (teacherId != null && !teacherId.equals(paperTeacher))) notFound();
            teacherId = paperTeacher;
        }

        if (teacherId == null || studentId == null || otherId == null) notFound();
        User teacher = actor.getId().equals(teacherId) ? actor : user(teacherId);
        if (!isTeacher(teacher.getRole())) notFound();
        if (!enrollments.studentHasTeacher(studentId, teacherId)) notFound();
        User other = actor.getId().equals(otherId) ? actor : user(otherId);
        if (actor.getRole() == Role.PARENT) {
            if (!teacher.isMessagesFromParents()) notFound();
        }
        if (isTeacher(actor.getRole()) && other.getRole() == Role.PARENT && !teacher.isMessagesFromParents()) notFound();
        return new Target(teacherId, otherId, studentId, attemptId, itemId, request.subject());
    }

    /**
     * Before {@link #requireCanRead} on many conversations in one transaction: loads in three queries the people, papers
     * and questions it looks up for each. Only saves queries; the rules are all there.
     */
    public void preload(Collection<Conversation> conversations) {
        if (conversations.isEmpty()) return;
        users.findAllById(conversations.stream().flatMap(c -> Stream.of(c.getTeacherId(), c.getOtherId())).distinct().toList());
        List<Conversation> onPapers = conversations.stream().filter(c -> c.getAttemptId() != null).toList();
        if (onPapers.isEmpty()) return;
        attempts.findAllById(onPapers.stream().map(Conversation::getAttemptId).distinct().toList());
        items.findAllById(onPapers.stream().map(Conversation::getItemId).distinct().toList());
    }

    public void requireCanRead(User actor, Conversation conversation) {
        if (!actor.getId().equals(conversation.getTeacherId()) && !actor.getId().equals(conversation.getOtherId())) notFound();
        User teacher = user(conversation.getTeacherId());
        User other = user(conversation.getOtherId());
        if (!isTeacher(teacher.getRole()) || conversation.getStudentId() == null
                || !enrollments.studentHasOrHadTeacher(conversation.getStudentId(), conversation.getTeacherId())) notFound();
        if (other.getRole() == Role.STUDENT && !other.getId().equals(conversation.getStudentId())) notFound();
        if (other.getRole() == Role.PARENT
                && users.findByIdAndParentId(conversation.getStudentId(), other.getId()).isEmpty()) notFound();
        if (conversation.getAttemptId() != null) {
            QuizAttempt attempt = attempts.findById(conversation.getAttemptId()).orElse(null);
            QuizItem item = items.findById(conversation.getItemId()).orElse(null);
            if (attempt == null || item == null || !attempt.getStudent().getId().equals(conversation.getStudentId())
                    || !item.getQuiz().getId().equals(attempt.getQuiz().getId())) notFound();
        }
    }

    public void requireCanSend(User actor, Conversation conversation) {
        requireCanRead(actor, conversation);
        if (!enrollments.studentHasTeacher(conversation.getStudentId(), conversation.getTeacherId())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Clasa e în arhivă: conversația se poate doar citi.");
        }
        if (actor.getRole() == Role.PARENT) {
            User teacher = user(conversation.getTeacherId());
            // The conversation stays theirs to read; writing waits until the teacher takes parent messages again
            if (!teacher.isMessagesFromParents()) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "Profesorul nu primește acum mesaje de la părinți.");
            }
            if (teacher.isParentsOfficeHoursOnly()) {
                var local = clock.instant().atZone(BUCHAREST);
                boolean workday = local.getDayOfWeek() != DayOfWeek.SATURDAY && local.getDayOfWeek() != DayOfWeek.SUNDAY;
                if (!workday || local.toLocalTime().isBefore(WORK_START) || !local.toLocalTime().isBefore(WORK_END)) {
                    throw new ResponseStatusException(HttpStatus.CONFLICT,
                            "Profesorul primește mesaje de la părinți în zilele lucrătoare, între 08:00 și 18:00.");
                }
            }
        }
    }

    private User user(Long id) { return users.findById(id).filter(u -> !u.isErased()).orElseGet(MessagingAccess::notFound); }

    private static boolean isTeacher(Role role) { return role == Role.TEACHER || role == Role.ADMIN; }
    private static <T> T notFound() { throw new ResponseStatusException(HttpStatus.NOT_FOUND); }

    public record Target(Long teacherId, Long otherId, Long studentId, Long attemptId, Long itemId, String subject) { }
}
