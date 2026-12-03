package ro.mathlms.quiz;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 4.2 on real Postgres: the bank lists only the teacher's questions; the success rate and the difficulty come from the
 * graded answers (under 10 = NEW); "maxSuccess=40" drops a question at 60%; text search; "unused"; picked questions
 * are copied into a test; the teacher can overrule a difficulty.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class QuestionBankIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private UserRepository userRepository;
    @Autowired private QuizRepository quizRepository;
    @Autowired private QuizItemRepository itemRepository;
    @Autowired private QuizAttemptRepository attemptRepository;
    @Autowired private JdbcTemplate jdbc;

    private User teacher;
    private User other;
    private QuizItem popular;   // 12 answers at 60%
    private QuizItem fresh;     // 3 answers
    private QuizItem unusedOne; // none
    private Quiz target;
    private String tag;

    @BeforeEach
    void setUp() {
        long n = System.nanoTime();
        tag = "bank" + n;
        teacher = userRepository.save(new User("bank-" + n + "@scoala.ro", "Prof Bank", Role.TEACHER));
        other = userRepository.save(new User("bank-alt-" + n + "@scoala.ro", "Alt Prof", Role.TEACHER));
        Quiz given = quiz("Dat " + n, teacher);
        popular = itemRepository.save(new QuizItem(given, 0, QuizItemType.OPEN, "Rezolvă ecuația " + tag, 10, null));
        fresh = itemRepository.save(new QuizItem(given, 1, QuizItemType.OPEN, "Calculează aria " + tag, 10, null));
        unusedOne = itemRepository.save(new QuizItem(quiz("Nedat " + n, teacher), 0, QuizItemType.SINGLE_CHOICE,
                "Alege fracția " + tag, 2, null));
        itemRepository.save(new QuizItem(quiz("Străin " + n, other), 0, QuizItemType.OPEN, "Altcuiva " + tag, 5, null));
        for (int i = 0; i < 12; i++) {
            answer(given, popular, 6, i < 3 ? fresh : null);
        }
        target = quiz("Țintă " + n, teacher);
    }

    private Quiz quiz(String title, User owner) {
        Quiz q = new Quiz(title, null);
        q.ownedBy(owner.getId());
        return quizRepository.save(q);
    }

    /** One student's graded paper: {@code points} at the popular question, and at the fresh one when given. */
    private void answer(Quiz quiz, QuizItem item, int points, QuizItem also) {
        User s = userRepository.save(new User("bank-s-" + System.nanoTime() + "@scoala.ro", "Elev", Role.STUDENT));
        QuizAttempt attempt = new QuizAttempt(quiz, s, Instant.now(), AttemptMode.TEST);
        attempt.submit();
        attempt.markGraded(points);
        attempt = attemptRepository.save(attempt);
        jdbc.update("insert into item_responses (attempt_id, item_id, awarded_points) values (?, ?, ?)",
                attempt.getId(), item.getId(), points);
        if (also != null) {
            jdbc.update("insert into item_responses (attempt_id, item_id, awarded_points) values (?, ?, ?)",
                    attempt.getId(), also.getId(), 9);
        }
    }

    private RequestPostProcessor as(User u) {
        return user(u.getEmail()).authorities(() -> "ROLE_TEACHER", () -> "STATUS_ACTIVE");
    }

    @Test
    void ratesAndDifficultiesComeFromTheAnswersAndTheFiltersUseThem() throws Exception {
        mockMvc.perform(get("/api/admin/question-bank").param("q", tag).with(as(teacher)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(3)) // not the other teacher's
                .andExpect(jsonPath("$.items[?(@.itemId == " + popular.getId() + ")].successPercent").value(contains(60)))
                .andExpect(jsonPath("$.items[?(@.itemId == " + popular.getId() + ")].difficulty").value(contains("MEDIUM")))
                .andExpect(jsonPath("$.items[?(@.itemId == " + fresh.getId() + ")].difficulty").value(contains("NEW")));

        mockMvc.perform(get("/api/admin/question-bank").param("q", tag).param("maxSuccess", "40").with(as(teacher)))
                .andExpect(jsonPath("$.total").value(0)); // 60% and 90%: both above
        mockMvc.perform(get("/api/admin/question-bank").param("q", tag).param("unused", "true").with(as(teacher)))
                .andExpect(jsonPath("$.items[*].itemId").value(contains((int) (long) unusedOne.getId())));
        mockMvc.perform(get("/api/admin/question-bank").param("q", "ecuația " + tag).with(as(teacher)))
                .andExpect(jsonPath("$.items[*].itemId").value(contains((int) (long) popular.getId())));
        mockMvc.perform(get("/api/admin/question-bank").param("q", tag).param("type", "SINGLE_CHOICE").with(as(teacher)))
                .andExpect(jsonPath("$.total").value(1));

        mockMvc.perform(put("/api/admin/quiz-items/" + fresh.getId() + "/difficulty").with(as(teacher)).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"difficulty\":\"HARD\"}"))
                .andExpect(status().isNoContent());
        mockMvc.perform(get("/api/admin/question-bank").param("q", tag).param("difficulty", "HARD").with(as(teacher)))
                .andExpect(jsonPath("$.items[*].itemId").value(contains((int) (long) fresh.getId())))
                .andExpect(jsonPath("$.items[0].difficultyOverridden").value(true));
    }

    @Test
    void pickedQuestionsAreCopiedToTheEndOfATestAndOnlyTheTeachersOwn() throws Exception {
        mockMvc.perform(post("/api/admin/quizzes/" + target.getId() + "/items/import").with(as(teacher)).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"itemIds\":[" + unusedOne.getId() + "," + popular.getId() + "]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.added").value(2));
        assertThat(itemRepository.findByQuizIdOrderByPosition(target.getId())).extracting(QuizItem::getStatement)
                .containsExactly("Alege fracția " + tag, "Rezolvă ecuația " + tag);

        mockMvc.perform(post("/api/admin/quizzes/" + target.getId() + "/items/import").with(as(other)).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"itemIds\":[" + popular.getId() + "]}"))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/admin/question-bank").param("q", tag).with(as(other)))
                .andExpect(jsonPath("$.items[*].statement").value(containsInAnyOrder("Altcuiva " + tag)));
    }
}
