package ro.mathlms.quiz;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.quiz.StudentQuizDtos.StartedAttemptDto;
import ro.mathlms.user.AccountStatus;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The statistics endpoints over HTTP (the marking rules are in AnswerKeyCorrectionIntegrationTest): the per-student
 * list, correcting a grilă key and a numeric answer (a second identical correction changes nothing), and a request
 * without the new answer is a 400.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(properties = {"app.quiz.expiry-job.initial-delay-ms=3600000", "app.quiz.expiry-job.interval-ms=3600000"})
@AutoConfigureMockMvc
class QuizStatsControllerIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private QuizAttemptService attemptService;
    @Autowired private QuizRepository quizRepository;
    @Autowired private QuizItemRepository itemRepository;
    @Autowired private QuizOptionRepository optionRepository;
    @Autowired private UserRepository userRepository;

    private User admin;
    private Quiz quiz;
    private QuizItem grila;
    private QuizOption markedRight;
    private QuizOption reallyRight;
    private QuizItem numeric;

    @BeforeEach
    void setUp() {
        String stamp = String.valueOf(System.nanoTime());
        admin = new User("admin-" + stamp + "@scoala.ro", "Admin", Role.ADMIN);
        ReflectionTestUtils.setField(admin, "status", AccountStatus.ACTIVE);
        admin = userRepository.save(admin);
        Quiz q = new Quiz("Statistici " + stamp, null);
        q.publish();
        quiz = quizRepository.save(q);
        grila = itemRepository.save(new QuizItem(quiz, 0, QuizItemType.SINGLE_CHOICE, "2 + 2 =", 5, null));
        markedRight = optionRepository.save(new QuizOption(grila, 0, "5", true));
        reallyRight = optionRepository.save(new QuizOption(grila, 1, "4", false));
        QuizItem n = new QuizItem(quiz, 1, QuizItemType.NUMERIC, "1 + 2 =", 5, null);
        n.expectNumber("4");
        numeric = itemRepository.save(n);
    }

    private RequestPostProcessor asAdmin() {
        return user(admin.getEmail()).authorities(() -> "ROLE_ADMIN", () -> "STATUS_ACTIVE");
    }

    private void handIn(String name, QuizOption choice, String number) {
        User student = userRepository.save(new User(name + System.nanoTime() + "@scoala.ro", name, Role.STUDENT));
        StartedAttemptDto attempt = attemptService.startAttempt(quiz.getId(), student.getEmail());
        attemptService.saveResponse(attempt.attemptId(), grila.getId(), choice.getId(), student.getEmail());
        attemptService.saveNumericResponse(attempt.attemptId(), numeric.getId(), number, null, null, student.getEmail());
        attemptService.submit(attempt.attemptId(), student.getEmail());
    }

    /** A paper with only the grilă answered, with how sure the student said they were (V117). */
    private void handInSaying(String name, QuizOption choice, Confidence confidence) {
        User student = userRepository.save(new User(name + System.nanoTime() + "@scoala.ro", name, Role.STUDENT));
        StartedAttemptDto attempt = attemptService.startAttempt(quiz.getId(), student.getEmail());
        attemptService.saveResponse(attempt.attemptId(), grila.getId(), choice.getId(), java.util.UUID.randomUUID(), 1L,
                confidence, student.getEmail());
        attemptService.submit(attempt.attemptId(), student.getEmail());
    }

    @Test
    void theStatisticsSayHowSureTheStudentsWereOfEachOption() throws Exception {
        handInSaying("Ana", markedRight, Confidence.GUESS);
        handInSaying("Ion", markedRight, Confidence.GUESS);
        handInSaying("Eva", markedRight, Confidence.GUESS);
        handInSaying("Dan", markedRight, Confidence.SURE);
        handInSaying("Ilie", reallyRight, Confidence.SURE);
        handInSaying("Rus", reallyRight, null);

        mockMvc.perform(get("/api/admin/quizzes/" + quiz.getId() + "/stats").with(asAdmin()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].options[0].chosen").value(4))
                .andExpect(jsonPath("$.items[0].options[0].rated").value(4))
                .andExpect(jsonPath("$.items[0].options[0].guessed").value(3))
                .andExpect(jsonPath("$.items[0].options[1].chosen").value(2))
                .andExpect(jsonPath("$.items[0].options[1].rated").value(1))
                .andExpect(jsonPath("$.items[0].options[1].sure").value(1))
                .andExpect(jsonPath("$.items[0].guessedRight.guessed").value(3))
                .andExpect(jsonPath("$.items[0].guessedRight.rated").value(4));
    }

    @Test
    void thePerStudentListShowsEveryPaper() throws Exception {
        handIn("Ana", reallyRight, "3");
        handIn("Ion", markedRight, "4");

        mockMvc.perform(get("/api/admin/quizzes/" + quiz.getId() + "/students").with(asAdmin()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.quizId").value(quiz.getId()))
                .andExpect(jsonPath("$.maxScore").value(10))
                .andExpect(jsonPath("$.students.length()").value(2));
    }

    @Test
    void correctingAKeyTwiceChangesTheGradesOnlyOnce() throws Exception {
        handIn("Ana", reallyRight, "3");
        handIn("Ion", markedRight, "4");
        String option = "{\"optionId\":" + reallyRight.getId() + "}";
        String number = "{\"value\":\"3\"}";

        mockMvc.perform(put("/api/admin/quiz-items/" + grila.getId() + "/correct-option").with(asAdmin()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(option))
                .andExpect(status().isOk()).andExpect(jsonPath("$.changedGrades").value(2));
        mockMvc.perform(put("/api/admin/quiz-items/" + grila.getId() + "/correct-option").with(asAdmin()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(option))
                .andExpect(status().isOk()).andExpect(jsonPath("$.changedGrades").value(0));

        mockMvc.perform(put("/api/admin/quiz-items/" + numeric.getId() + "/correct-number").with(asAdmin()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(number))
                .andExpect(status().isOk()).andExpect(jsonPath("$.changedGrades").value(2));
        mockMvc.perform(put("/api/admin/quiz-items/" + numeric.getId() + "/correct-number").with(asAdmin()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(number))
                .andExpect(status().isOk()).andExpect(jsonPath("$.changedGrades").value(0));
    }

    @Test
    void aCorrectionWithoutTheNewAnswerIsA400() throws Exception {
        mockMvc.perform(put("/api/admin/quiz-items/" + grila.getId() + "/correct-option").with(asAdmin()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isBadRequest());
        mockMvc.perform(put("/api/admin/quiz-items/" + numeric.getId() + "/correct-number").with(asAdmin()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"value\":\" \"}"))
                .andExpect(status().isBadRequest());
    }
}
