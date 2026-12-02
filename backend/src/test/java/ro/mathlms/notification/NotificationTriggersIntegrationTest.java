package ro.mathlms.notification;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.quiz.Quiz;
import ro.mathlms.quiz.QuizAttempt;
import ro.mathlms.quiz.QuizAttemptRepository;
import ro.mathlms.quiz.QuizItem;
import ro.mathlms.quiz.QuizItemRepository;
import ro.mathlms.quiz.QuizItemType;
import ro.mathlms.quiz.QuizRepository;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Where the bell rings, on real Postgres through the HTTP API: a hand-in waiting for grading tells the teacher who owns
 * the test; the final grade tells the student and their linked parent - each with a link to a page they can open.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class NotificationTriggersIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private UserRepository userRepository;
    @Autowired private QuizRepository quizRepository;
    @Autowired private QuizItemRepository itemRepository;
    @Autowired private QuizAttemptRepository attemptRepository;
    @Autowired private NotificationRepository notificationRepository;

    private User teacher;
    private User student;
    private User parent;
    private Quiz quiz;
    private QuizItem open;
    private String stamp;

    @BeforeEach
    void setUp() {
        stamp = String.valueOf(System.nanoTime());
        teacher = userRepository.save(new User("prof-" + stamp + "@scoala.ro", "Prof. Ionescu", Role.ADMIN));
        parent = userRepository.save(new User("mama-" + stamp + "@scoala.ro", "Maria Pop", Role.PARENT));
        User child = new User("elev-" + stamp + "@scoala.ro", "Ana Pop", Role.STUDENT);
        child.linkParent(parent);
        student = userRepository.save(child);
        Quiz made = new Quiz("Teză " + stamp, null);
        made.ownedBy(teacher.getId());
        quiz = quizRepository.save(made);
        open = itemRepository.save(new QuizItem(quiz, 0, QuizItemType.OPEN, "Demonstrează", 5, null));
    }

    private RequestPostProcessor asTeacher() {
        return user(teacher.getEmail()).roles("ADMIN");
    }

    private RequestPostProcessor asStudent() {
        return user(student.getEmail()).authorities(() -> "ROLE_STUDENT", () -> "STATUS_ACTIVE");
    }

    private List<Notification> of(User user) {
        return notificationRepository.findAll().stream().filter(n -> n.getUserId().equals(user.getId())).toList();
    }

    @Test
    void aHandInWaitingForGradingTellsTheTeacherWhoOwnsTheTest() throws Exception {
        QuizAttempt attempt = attemptRepository.save(new QuizAttempt(quiz, student));

        mockMvc.perform(post("/api/quiz/attempts/" + attempt.getId() + "/submit").with(asStudent()).with(csrf()))
                .andExpect(status().isOk());

        List<Notification> mine = of(teacher);
        assertThat(mine).hasSize(1);
        Notification n = mine.getFirst();
        assertThat(n.getType()).isEqualTo(NotificationType.SUBMISSION_RECEIVED);
        assertThat(n.getLink()).isEqualTo("/admin/grading?attempt=" + attempt.getId());
        assertThat(n.getTitle()).contains("Ana Pop");
        assertThat(n.getBody()).contains("Teză " + stamp);
        assertThat(of(student)).isEmpty();
    }

    @Test
    void theFinalGradeTellsTheStudentAndTheLinkedParent() throws Exception {
        QuizAttempt started = new QuizAttempt(quiz, student);
        started.submit();
        QuizAttempt attempt = attemptRepository.save(started);
        mockMvc.perform(put("/api/admin/quiz/attempts/" + attempt.getId() + "/responses/" + open.getId() + "/grade")
                        .with(asTeacher()).with(csrf()).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"points\":4}"))
                .andExpect(status().isNoContent());
        assertThat(of(student)).isEmpty(); // a graded answer is not yet the grade

        mockMvc.perform(post("/api/admin/quiz/attempts/" + attempt.getId() + "/mark-graded")
                        .with(asTeacher()).with(csrf()))
                .andExpect(status().is2xxSuccessful());

        List<Notification> theirs = of(student);
        assertThat(theirs).hasSize(1);
        assertThat(theirs.getFirst().getType()).isEqualTo(NotificationType.RESULT_READY);
        assertThat(theirs.getFirst().getLink()).isEqualTo("/quizzes/attempts/" + attempt.getId() + "/result");
        assertThat(theirs.getFirst().getBody()).contains("4 p din 5");

        List<Notification> parents = of(parent);
        assertThat(parents).hasSize(1);
        assertThat(parents.getFirst().getType()).isEqualTo(NotificationType.RESULT_READY);
        assertThat(parents.getFirst().getLink())
                .isEqualTo("/parent/children/" + student.getId() + "/attempts/" + attempt.getId());
        assertThat(parents.getFirst().getTitle()).contains("Ana Pop");
    }
}
