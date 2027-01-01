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
import ro.mathlms.content.SchoolClass;
import ro.mathlms.content.SchoolClassRepository;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** „Publică selectate” and „Salvează ca șabloane”: each ticked test on its own, what it has of its own stays. */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class PublishSeveralIntegrationTest {

    @Autowired private MockMvc mvc;
    @Autowired private UserRepository users;
    @Autowired private QuizRepository quizzes;
    @Autowired private QuizItemRepository items;

    @Autowired private SchoolClassRepository classes;

    private User prof;
    private SchoolClass eighth;

    @BeforeEach
    void setUp() {
        prof = users.save(new User("prof" + System.nanoTime() + "@scoala.ro", "Prof Unu", Role.TEACHER));
        eighth = classOf(prof);
    }

    private SchoolClass classOf(User teacher) {
        SchoolClass created = new SchoolClass("8A " + System.nanoTime(), null);
        created.assignTeacher(teacher.getId());
        return classes.save(created);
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
        return send("publish", body.replace("}", ",\"classIfNone\":%d}".formatted(eighth.getId())));
    }

    private ResultActions send(String path, String body) throws Exception {
        return mvc.perform(post("/api/admin/quizzes/" + path).with(csrf())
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
        assertThat(quizzes.findVisibleToClasses(QuizStatus.PUBLISHED, List.of(eighth.getId()))).extracting(Quiz::getTitle)
                .contains("Fără limită", "Cu trei");
        assertThat(quizzes.findByStatusAndSchoolClassIsNullOrderByTitle(QuizStatus.PUBLISHED)).as("not for every student")
                .extracting(Quiz::getId).doesNotContain(unlimited.getId(), three.getId());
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
    void aTestKeepsTheClassItHas() throws Exception {
        SchoolClass seventh = classOf(prof);
        Quiz quiz = draft(prof, "Al celor de a 7-a", 1, true);
        quiz.assignToClass(seventh);
        quizzes.save(quiz);

        publish("{\"ids\":[%d]}".formatted(quiz.getId())).andExpect(jsonPath("$.published").value(1));
        assertThat(quizzes.findVisibleToClasses(QuizStatus.PUBLISHED, List.of(seventh.getId()))).extracting(Quiz::getId)
                .contains(quiz.getId());
    }

    @Test
    void aTeacherCannotPublishForEveryStudentNorForSomebodyElsesClass() throws Exception {
        Quiz quiz = draft(prof, "Fără clasă", 1, true);
        send("publish", "{\"ids\":[%d]}".formatted(quiz.getId())).andExpect(status().isOk())
                .andExpect(jsonPath("$.published").value(0))
                .andExpect(jsonPath("$.notPublished[0].reason").value(containsString("Alege clasa testului")));

        SchoolClass theirs = classOf(users.save(new User("alt" + System.nanoTime() + "@scoala.ro", "Prof Doi", Role.TEACHER)));
        send("publish", "{\"ids\":[%d],\"classIfNone\":%d}".formatted(quiz.getId(), theirs.getId()))
                .andExpect(status().isNotFound());
        assertThat(now(quiz).getStatus()).isEqualTo(QuizStatus.DRAFT);
    }

    @Test
    void onItsOwnATestWithoutAClassIsPublishedOnlyByAnAdminUnlessItIsAClassHomework() throws Exception {
        Quiz quiz = draft(prof, "Copie fără clasă", 1, true);
        send(quiz.getId() + "/publish", "{}").andExpect(status().isBadRequest())
                .andExpect(content().string(containsString("Alege întâi clasa testului")));
        assertThat(now(quiz).getStatus()).isEqualTo(QuizStatus.DRAFT);

        send(quiz.getId() + "/publish-and-assign", "{\"schoolClassId\":%d,\"dueAt\":\"%s\"}"
                .formatted(eighth.getId(), Instant.now().plus(Duration.ofDays(3)))).andExpect(status().isCreated());
        assertThat(now(quiz).getStatus()).isEqualTo(QuizStatus.PUBLISHED);
        assertThat(quizzes.findByStatusAndSchoolClassIsNullOrderByTitle(QuizStatus.PUBLISHED)).extracting(Quiz::getId)
                .as("the class's, not every student's").doesNotContain(quiz.getId());

        Quiz forAll = draft(prof, "Pentru toți", 1, true);
        mvc.perform(post("/api/admin/quizzes/" + forAll.getId() + "/publish").with(csrf())
                .with(user("admin@scoala.ro").authorities(() -> "ROLE_ADMIN", () -> "STATUS_ACTIVE"))).andExpect(status().isOk());
        assertThat(now(forAll).getStatus()).isEqualTo(QuizStatus.PUBLISHED);
    }

    @Test
    void theTemplatesFeedTheSimulationWhileTheTestsStayDrafts() throws Exception {
        Quiz one = draft(prof, "Testul 1", null, true);
        Quiz two = draft(prof, "Testul 2", null, true);
        Quiz empty = draft(prof, "Gol", null, false);
        String body = "{\"ids\":[%d,%d,%d]}".formatted(one.getId(), two.getId(), empty.getId());

        send("templates", body).andExpect(status().isOk())
                .andExpect(jsonPath("$.saved", hasSize(2)))
                .andExpect(jsonPath("$.refused", hasSize(1)))
                .andExpect(jsonPath("$.refused[0].title").value("Gol"));

        List<Quiz> templates = quizzes.findByTeacherIdAndTemplateTrueOrderByIdDesc(prof.getId());
        assertThat(templates).extracting(Quiz::getTitle).containsExactly("Testul 2", "Testul 1");
        assertThat(templates).allSatisfy(t -> assertThat(items.countByQuizId(t.getId())).isEqualTo(1));
        assertThat(quizzes.findSimulationBankIds(prof.getId()))
                .containsExactlyInAnyOrderElementsOf(templates.stream().map(Quiz::getId).toList());
        assertThat(now(one).getStatus()).isEqualTo(QuizStatus.DRAFT);

        send("templates", body).andExpect(status().isOk()) // pressed again: no second copies
                .andExpect(jsonPath("$.saved", hasSize(0)))
                .andExpect(jsonPath("$.refused[0].reason").value(containsString("Ai deja un șablon")));
        assertThat(quizzes.findByTeacherIdAndTemplateTrueOrderByIdDesc(prof.getId())).hasSize(2);
    }

    @Test
    void anEmptyListOrANumberOutOfRangeIsRefused() throws Exception {
        publish("{\"ids\":[]}").andExpect(status().isBadRequest());
        publish("{\"ids\":[1],\"attemptsIfUnlimited\":0}").andExpect(status().isBadRequest());
    }
}
