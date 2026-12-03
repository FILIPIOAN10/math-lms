package ro.mathlms.quiz;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 3.6 on real Postgres: a deleted question leaves the test at once but "Anulează" brings it back with its options for
 * 10 minutes; later it is a 409; another teacher cannot; the nightly purge removes it for good; deleting the whole test
 * takes its deleted questions along.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class QuestionUndoIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private UserRepository userRepository;
    @Autowired private QuizRepository quizRepository;
    @Autowired private QuizItemRepository itemRepository;
    @Autowired private QuizOptionRepository optionRepository;
    @Autowired private DeletedQuestionPurger purger;
    @Autowired private JdbcTemplate jdbc;

    private User teacher;
    private User other;
    private Quiz quiz;
    private QuizItem first;
    private QuizItem second;

    @BeforeEach
    void setUp() {
        long n = System.nanoTime();
        teacher = userRepository.save(new User("undo-" + n + "@scoala.ro", "Prof Undo", Role.TEACHER));
        other = userRepository.save(new User("undo-alt-" + n + "@scoala.ro", "Alt Prof", Role.TEACHER));
        Quiz q = new Quiz("Undo " + n, null);
        q.ownedBy(teacher.getId());
        quiz = quizRepository.save(q);
        first = itemRepository.save(new QuizItem(quiz, 0, QuizItemType.SINGLE_CHOICE, "2+2", 2, null));
        optionRepository.save(new QuizOption(first, 0, "4", true));
        optionRepository.save(new QuizOption(first, 1, "5", false));
        second = itemRepository.save(new QuizItem(quiz, 1, QuizItemType.OPEN, "Rezolvă", 3, null));
    }

    private RequestPostProcessor as(User u) {
        return user(u.getEmail()).authorities(() -> "ROLE_TEACHER", () -> "STATUS_ACTIVE");
    }

    private void deleteFirst() throws Exception {
        mockMvc.perform(delete("/api/admin/quiz-items/" + first.getId()).with(as(teacher)).with(csrf()))
                .andExpect(status().isNoContent());
    }

    @Test
    void aDeletedQuestionLeavesTheTestAndAnuleazaBringsItBackWithItsOptions() throws Exception {
        deleteFirst();
        assertThat(itemRepository.findByQuizIdOrderByPosition(quiz.getId())).extracting(QuizItem::getId)
                .containsExactly(second.getId());
        assertThat(itemRepository.countByQuizId(quiz.getId())).isEqualTo(1);

        // another teacher: as if it did not exist
        mockMvc.perform(post("/api/admin/quiz-items/" + first.getId() + "/restore").with(as(other)).with(csrf()))
                .andExpect(status().isNotFound());

        mockMvc.perform(post("/api/admin/quiz-items/" + first.getId() + "/restore").with(as(teacher)).with(csrf()))
                .andExpect(status().isNoContent());
        assertThat(itemRepository.findByQuizIdOrderByPosition(quiz.getId())).extracting(QuizItem::getId)
                .containsExactly(first.getId(), second.getId());
        assertThat(optionRepository.findByItemIdOrderByPosition(first.getId())).hasSize(2);

        // a live question cannot be "restored"
        mockMvc.perform(post("/api/admin/quiz-items/" + first.getId() + "/restore").with(as(teacher)).with(csrf()))
                .andExpect(status().isNotFound());
    }

    @Test
    void elevenMinutesLaterItIsTooLate() throws Exception {
        deleteFirst();
        jdbc.update("update quiz_items set deleted_at = now() - interval '11 minutes' where id = ?", first.getId());

        mockMvc.perform(post("/api/admin/quiz-items/" + first.getId() + "/restore").with(as(teacher)).with(csrf()))
                .andExpect(status().isConflict())
                .andExpect(content().string(containsString("10 minute")));
    }

    @Test
    void theNightlyPurgeRemovesWhatWasDeletedMoreThanADayAgo() throws Exception {
        deleteFirst();
        assertThat(purger.purgeOld()).isZero(); // a moment ago: kept
        jdbc.update("update quiz_items set deleted_at = now() - interval '25 hours' where id = ?", first.getId());

        assertThat(purger.purgeOld()).isGreaterThanOrEqualTo(1);
        assertThat(jdbc.queryForObject("select count(*) from quiz_items where id = ?", Long.class, first.getId())).isZero();
        assertThat(jdbc.queryForObject("select count(*) from quiz_options where item_id = ?", Long.class, first.getId())).isZero();
    }

    @Test
    void deletingTheTestTakesItsDeletedQuestionsAlong() throws Exception {
        deleteFirst();
        mockMvc.perform(delete("/api/admin/quizzes/" + quiz.getId()).with(as(teacher)).with(csrf()))
                .andExpect(status().isNoContent());
        assertThat(quizRepository.findById(quiz.getId())).isEmpty();
        assertThat(jdbc.queryForObject("select count(*) from quiz_items where quiz_id = ?", Long.class, quiz.getId())).isZero();
    }
}
