package ro.mathlms.messaging;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.server.ResponseStatusException;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.quiz.QuizAttemptRepository;
import ro.mathlms.quiz.QuizItemRepository;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class MessagingAccessTest {
    @Mock UserRepository users;
    @Mock EnrollmentRepository enrollments;
    @Mock QuizAttemptRepository attempts;
    @Mock QuizItemRepository items;

    private MessagingAccess access() {
        return new MessagingAccess(users, enrollments, attempts, items,
                Clock.fixed(Instant.parse("2026-12-03T12:00:00Z"), ZoneOffset.UTC));
    }

    @Test
    void studentCannotStartWithAnUnrelatedTeacher() {
        User student = user(1L, "elev@example.com", Role.STUDENT);
        User teacher = user(2L, "prof@example.com", Role.TEACHER);
        when(users.findById(2L)).thenReturn(Optional.of(teacher));
        when(enrollments.studentHasTeacher(1L, 2L)).thenReturn(false);

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
                () -> access().target(student, new MessagingDtos.ConversationStartRequest(2L, null, null, null, null, null)));

        assertEquals(404, error.getStatusCode().value());
    }

    @Test
    void parentCannotStartWhenTheTeacherHasTurnedParentMessagesOff() {
        User parent = user(1L, "parinte@example.com", Role.PARENT);
        User child = user(3L, "elev@example.com", Role.STUDENT);
        User teacher = user(2L, "prof@example.com", Role.TEACHER);
        teacher.setMessagingPreferences(false, false, null);
        when(users.findByIdAndParentId(3L, 1L)).thenReturn(Optional.of(child));
        when(users.findById(2L)).thenReturn(Optional.of(teacher));
        when(enrollments.studentHasTeacher(3L, 2L)).thenReturn(true);

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
                () -> access().target(parent, new MessagingDtos.ConversationStartRequest(2L, null, 3L, null, null, null)));

        assertEquals(404, error.getStatusCode().value());
    }

    @Test
    void studentCannotCreateAConversationWithAnotherStudentByPassingTheirId() {
        User student = user(1L, "elev@example.com", Role.STUDENT);
        User teacher = user(2L, "prof@example.com", Role.TEACHER);
        when(users.findById(2L)).thenReturn(Optional.of(teacher));
        when(enrollments.studentHasTeacher(1L, 2L)).thenReturn(true);

        MessagingAccess.Target target = access().target(student,
                new MessagingDtos.ConversationStartRequest(2L, 99L, null, null, null, null));

        assertEquals(1L, target.otherId());
    }

    @Test
    void theConversationOfAnArchivedClassIsReadButNotContinued() {
        User student = user(1L, "elev@example.com", Role.STUDENT);
        User teacher = user(2L, "prof@example.com", Role.TEACHER);
        Conversation conversation = org.mockito.Mockito.mock(Conversation.class);
        when(conversation.getTeacherId()).thenReturn(2L);
        when(conversation.getOtherId()).thenReturn(1L);
        when(conversation.getStudentId()).thenReturn(1L);
        when(conversation.getAttemptId()).thenReturn(null); // about no paper: a mock would answer 0
        when(users.findById(1L)).thenReturn(Optional.of(student));
        when(users.findById(2L)).thenReturn(Optional.of(teacher));
        when(enrollments.studentHasOrHadTeacher(1L, 2L)).thenReturn(true);
        when(enrollments.studentHasTeacher(1L, 2L)).thenReturn(false);

        for (User who : List.of(student, teacher)) {
            access().requireCanRead(who, conversation);
            ResponseStatusException error = assertThrows(ResponseStatusException.class,
                    () -> access().requireCanSend(who, conversation));
            assertEquals(409, error.getStatusCode().value());
        }
    }

    @Test
    void aNonParticipantGetsNotFound() {
        User stranger = user(5L, "stranger@example.com", Role.STUDENT);
        Conversation conversation = org.mockito.Mockito.mock(Conversation.class);
        when(conversation.getTeacherId()).thenReturn(2L);
        when(conversation.getOtherId()).thenReturn(1L);
        ResponseStatusException error = assertThrows(ResponseStatusException.class,
                () -> access().requireCanRead(stranger, conversation));
        assertEquals(404, error.getStatusCode().value());
    }

    private static User user(long id, String email, Role role) {
        User user = new User(email, "Utilizator Test", role);
        ReflectionTestUtils.setField(user, "id", id);
        return user;
    }
}
