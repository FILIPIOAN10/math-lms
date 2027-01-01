package ro.mathlms.quiz;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** „Publică selectate”: each ticked draft on its own, with a limit on attempts for those that have none. */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class PublishSeveralIntegrationTest {

    @Autowired private MockMvc mvc;
    @Autowired private UserRepository users;
    @Autowired private QuizRepository quizzes;
    @Autowired private QuizItemRepository items;

    private User prof;

    @BeforeEach
    void setUp() {
        prof = users.save(new User("prof" + System.nanoTime() + "@scoala.ro", "Prof Unu", Role.TEACHER));
    }

    private Quiz draft(User owner, String title, Integer attempts, boolean withQuestion) {
        Quiz quiz = new Quiz(title, null);
        quiz.ownedBy(owner.getId());
        quiz.limitAttempts(attempts);
        quiz = quizzes.save(quiz);
        if (withQuestion) {
            items.save(new QuizItem(quiz, 0, QuizItemType.OPEN, "Rezolvă.", 4, null));
        }
        return quiz;
    }

    private ResultActions publish(String body) throws Exception {
        return mvc.perform(post("/api/admin/quizzes/publish").with(csrf())
                .with(user(prof.getEmail()).authorities(() -> "ROLE_TEACHER", () -> "STATUS_ACTIVE"))
                .contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private Quiz now(Quiz quiz) {
        return quizzes.findById(quiz.getId()).orElseThrow();
    }

    @Test
    void publishesEachOneAndLimitsOnlyThoseWithoutALimit() throws Exception {
        Quiz unlimited = draft(prof, "Fără limită", null, true);
        Quiz three = draft(prof, "Cu trei", 3, true);
        Quiz empty = draft(prof, "Fără întrebări", null, false);

        publish("{\"ids\":[%d,%d,%d],\"attemptsIfUnlimited\":1}".formatted(unlimited.getId(), three.getId(), empty.getId()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.published").value(2))
                .andExpect(jsonPath("$.notPublished", hasSize(1)))
                .andExpect(jsonPath("$.notPublished[0].title").value("Fără întrebări"))
                .andExpect(jsonPath("$.notPublished[0].reason").value(containsString("cel puțin o întrebare")));

        assertThat(now(unlimited).getStatus()).isEqualTo(QuizStatus.PUBLISHED);
        assertThat(now(unlimited).getMaxAttempts()).isEqualTo(1);
        assertThat(now(three).getStatus()).isEqualTo(QuizStatus.PUBLISHED);
        assertThat(now(three).getMaxAttempts()).isEqualTo(3);
        assertThat(now(empty).getStatus()).isEqualTo(QuizStatus.DRAFT);
        assertThat(now(empty).getMaxAttempts()).as("the refused one is left as it was").isNull();
    }

    @Test
    void withoutANumberTheyStayUnlimited() throws Exception {
        Quiz quiz = draft(prof, "Nelimitat", null, true);
        publish("{\"ids\":[%d]}".formatted(quiz.getId())).andExpect(status().isOk());
        assertThat(now(quiz).getStatus()).isEqualTo(QuizStatus.PUBLISHED);
        assertThat(now(quiz).getMaxAttempts()).isNull();
    }

    @Test
    void oneTestOfSomebodyElseRefusesThemAll() throws Exception {
        User other = users.save(new User("alt" + System.nanoTime() + "@scoala.ro", "Prof Doi", Role.TEACHER));
        Quiz mine = draft(prof, "Al meu", null, true);
        Quiz theirs = draft(other, "Al altcuiva", null, true);

        publish("{\"ids\":[%d,%d],\"attemptsIfUnlimited\":1}".formatted(mine.getId(), theirs.getId()))
                .andExpect(status().isNotFound());
        assertThat(now(mine).getStatus()).isEqualTo(QuizStatus.DRAFT);
        assertThat(now(theirs).getStatus()).isEqualTo(QuizStatus.DRAFT);
    }

    @Test
    void anEmptyListOrANumberOutOfRangeIsRefused() throws Exception {
        publish("{\"ids\":[]}").andExpect(status().isBadRequest());
        publish("{\"ids\":[1],\"attemptsIfUnlimited\":0}").andExpect(status().isBadRequest());
    }
}
