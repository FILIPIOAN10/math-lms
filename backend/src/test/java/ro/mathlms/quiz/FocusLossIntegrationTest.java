package ro.mathlms.quiz;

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
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 3.4 on real Postgres: leaving a running test is counted only where the teacher asked for it (an EN mock), the
 * grading page shows the count, a test that does not track it says nothing, and another student's attempt is a 404.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class FocusLossIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private UserRepository userRepository;
    @Autowired private QuizRepository quizRepository;
    @Autowired private QuizItemRepository itemRepository;
    @Autowired private QuizOptionRepository optionRepository;
    @Autowired private QuizAttemptService attempts;
    @Autowired private AttemptGradingService grading;
    @Autowired private QuizAdminService admin;

    private User ana;

    @BeforeEach
    void setUp() {
        ana = userRepository.save(new User("focus-" + System.nanoTime() + "@scoala.ro", "Ana Focus", Role.STUDENT));
    }

    private Long publishedQuiz(boolean tracked) {
        Quiz quiz = new Quiz("Simulare " + System.nanoTime(), null);
        quiz.publish();
        quiz.trackFocusLoss(tracked);
        Quiz saved = quizRepository.save(quiz);
        QuizItem item = itemRepository.save(new QuizItem(saved, 0, QuizItemType.SINGLE_CHOICE, "2+2", 1, null));
        optionRepository.save(new QuizOption(item, 0, "4", true));
        return saved.getId();
    }

    private RequestPostProcessor asStudent(User u) {
        return user(u.getEmail()).authorities(() -> "ROLE_STUDENT", () -> "STATUS_ACTIVE");
    }

    private RequestPostProcessor asTeacher(User u) {
        return user(u.getEmail()).authorities(() -> "ROLE_TEACHER", () -> "STATUS_ACTIVE");
    }

    @Test
    void aTrackedTestCountsEachLeaveAndTheTeacherSeesIt() throws Exception {
        var started = attempts.startAttempt(publishedQuiz(true), ana.getEmail(), AttemptMode.TEST);
        assertThat(started.focusTracked()).isTrue();

        for (int i = 0; i < 2; i++) {
            mockMvc.perform(post("/api/quiz/attempts/" + started.attemptId() + "/focus-lost").with(asStudent(ana)).with(csrf()))
                    .andExpect(status().isNoContent());
        }
        attempts.submit(started.attemptId(), ana.getEmail());
        assertThat(grading.getAttemptForGrading(started.attemptId()).focusLostCount()).isEqualTo(2);
    }

    @Test
    void anUntrackedTestCountsNothingAndShowsNothing() {
        var started = attempts.startAttempt(publishedQuiz(false), ana.getEmail(), AttemptMode.TEST);
        assertThat(started.focusTracked()).isFalse();
        assertThat(attempts.focusLost(started.attemptId(), ana.getEmail())).isZero();
        attempts.submit(started.attemptId(), ana.getEmail());
        assertThat(grading.getAttemptForGrading(started.attemptId()).focusLostCount()).isNull();
    }

    @Test
    void anotherStudentsAttemptIsNotFound() throws Exception {
        var started = attempts.startAttempt(publishedQuiz(true), ana.getEmail(), AttemptMode.TEST);
        User other = userRepository.save(new User("other-" + System.nanoTime() + "@scoala.ro", "Alt", Role.STUDENT));
        mockMvc.perform(post("/api/quiz/attempts/" + started.attemptId() + "/focus-lost").with(asStudent(other)).with(csrf()))
                .andExpect(status().isNotFound());
    }

    @Test
    void aCopyKeepsTheSetting() {
        Long id = publishedQuiz(true);
        assertThat(admin.copyQuiz(id).isTrackFocusLoss()).isTrue();
    }

    @Test
    void anotherTeacherCannotReadOrChangeFocusTrackingAndOwnerCanEnableIt() throws Exception {
        String stamp = String.valueOf(System.nanoTime());
        User owner = userRepository.save(new User("prof-own-" + stamp + "@scoala.ro", "Prof Owner", Role.TEACHER));
        User otherTeacher = userRepository.save(new User("prof-oth-" + stamp + "@scoala.ro", "Prof Other", Role.TEACHER));

        Quiz quiz = new Quiz("Test Focus " + stamp, null);
        quiz.ownedBy(owner.getId());
        Long quizId = quizRepository.save(quiz).getId();

        mockMvc.perform(get("/api/admin/quizzes/{id}/focus-tracking", quizId).with(asTeacher(otherTeacher)))
                .andExpect(status().isNotFound());

        mockMvc.perform(put("/api/admin/quizzes/{id}/focus-tracking", quizId)
                        .with(asTeacher(otherTeacher)).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"enabled\":true}"))
                .andExpect(status().isNotFound());

        mockMvc.perform(get("/api/admin/quizzes/{id}/focus-tracking", quizId).with(asTeacher(owner)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.enabled").value(false));

        mockMvc.perform(put("/api/admin/quizzes/{id}/focus-tracking", quizId)
                        .with(asTeacher(owner)).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"enabled\":true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.enabled").value(true));

        mockMvc.perform(get("/api/admin/quizzes/{id}/focus-tracking", quizId).with(asTeacher(owner)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.enabled").value(true));
    }
}
