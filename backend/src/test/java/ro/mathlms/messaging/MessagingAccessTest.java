package ro.mathlms.messaging;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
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

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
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
        return accessAt("2026-12-03T12:00:00Z");
    }

    private MessagingAccess accessAt(String utc) {
        return new MessagingAccess(users, enrollments, attempts, items, Clock.fixed(Instant.parse(utc), ZoneOffset.UTC));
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

    /** "Only in office hours": Monday to Friday, 08:00 to 18:00 on a clock in Romania (UTC+2 in winter, UTC+3 in summer). */
    @ParameterizedTest(name = "{2}")
    @CsvSource({
            "2026-12-03T05:59:59Z, false, Thursday 07:59:59",
            "2026-12-03T06:00:00Z, true,  Thursday 08:00",
            "2026-12-03T15:59:59Z, true,  Thursday 17:59:59",
            "2026-12-03T16:00:00Z, false, Thursday 18:00",
            "2026-07-02T04:59:59Z, false, in summer 07:59:59",
            "2026-07-02T05:00:00Z, true,  in summer 08:00",
            "2026-07-02T14:59:59Z, true,  in summer 17:59:59",
            "2026-07-02T15:00:00Z, false, in summer 18:00",
            "2026-12-04T10:00:00Z, true,  Friday at noon",
            "2026-12-05T10:00:00Z, false, Saturday at noon",
            "2026-12-06T10:00:00Z, false, Sunday at noon",
            "2026-12-07T10:00:00Z, true,  Monday at noon",
    })
    void aParentWritesOnlyInTheOfficeHoursTheTeacherAskedFor(String utc, boolean open, String when) {
        User parent = user(1L, "parinte@example.com", Role.PARENT);
        Conversation conversation = conversationAboutAChild(parent, true);

        if (open) {
            assertDoesNotThrow(() -> accessAt(utc).requireCanSend(parent, conversation));
            return;
        }
        ResponseStatusException error = assertThrows(ResponseStatusException.class,
                () -> accessAt(utc).requireCanSend(parent, conversation));
        assertEquals(409, error.getStatusCode().value());
        assertEquals("Profesorul primește mesaje de la părinți în zilele lucrătoare, între 08:00 și 18:00.", error.getReason());
        assertDoesNotThrow(() -> accessAt(utc).requireCanRead(parent, conversation)); // reading never closes
    }

    @Test
    void theOfficeHoursAreForParentsOfTeachersWhoAskedForThem() {
        String saturdayNight = "2026-12-05T21:00:00Z";
        User parent = user(1L, "parinte@example.com", Role.PARENT);

        Conversation limited = conversationAboutAChild(parent, true);
        User teacher = users.findById(2L).orElseThrow();
        assertDoesNotThrow(() -> accessAt(saturdayNight).requireCanSend(teacher, limited)); // the teacher answers any time

        Conversation unlimited = conversationAboutAChild(parent, false);
        assertDoesNotThrow(() -> accessAt(saturdayNight).requireCanSend(parent, unlimited));
    }

    @Test
    void aStudentWritesAtAnyHour() {
        User student = user(3L, "elev@example.com", Role.STUDENT);
        User teacher = user(2L, "prof@example.com", Role.TEACHER);
        teacher.setMessagingPreferences(true, true, null);
        Conversation conversation = conversation(student);
        when(users.findById(2L)).thenReturn(Optional.of(teacher));

        assertDoesNotThrow(() -> accessAt("2026-12-05T21:00:00Z").requireCanSend(student, conversation));
    }

    /** A parent's conversation with teacher 2 about their child 3, who is in the teacher's class. */
    private Conversation conversationAboutAChild(User parent, boolean officeHoursOnly) {
        User teacher = user(2L, "prof@example.com", Role.TEACHER);
        teacher.setMessagingPreferences(true, officeHoursOnly, null);
        when(users.findById(2L)).thenReturn(Optional.of(teacher));
        when(users.findByIdAndParentId(3L, parent.getId())).thenReturn(Optional.of(user(3L, "elev@example.com", Role.STUDENT)));
        return conversation(parent);
    }

    /** {@code other}'s conversation with teacher 2 about student 3, about no paper. */
    private Conversation conversation(User other) {
        Conversation conversation = org.mockito.Mockito.mock(Conversation.class);
        when(conversation.getTeacherId()).thenReturn(2L);
        when(conversation.getOtherId()).thenReturn(other.getId());
        when(conversation.getStudentId()).thenReturn(3L);
        when(conversation.getAttemptId()).thenReturn(null); // a mock would answer 0
        when(users.findById(other.getId())).thenReturn(Optional.of(other));
        when(enrollments.studentHasOrHadTeacher(3L, 2L)).thenReturn(true);
        when(enrollments.studentHasTeacher(3L, 2L)).thenReturn(true);
        return conversation;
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
