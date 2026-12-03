package ro.mathlms.quiz;

import com.jayway.jsonpath.JsonPath;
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

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 4.1 on real Postgres: "Salvează ca șablon" keeps a copy out of the test list that cannot be published; a test made
 * from it has the same questions and is a draft; the built-in templates set the time and attempts; another teacher's
 * template is a 404.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class QuizTemplateIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private UserRepository userRepository;
    @Autowired private QuizRepository quizRepository;
    @Autowired private QuizItemRepository itemRepository;
    @Autowired private QuizOptionRepository optionRepository;
    @Autowired private ro.mathlms.content.SchoolClassRepository classRepository;

    private User teacher;
    private User other;
    private Quiz quiz;

    @BeforeEach
    void setUp() {
        long n = System.nanoTime();
        teacher = userRepository.save(new User("tpl-" + n + "@scoala.ro", "Prof Tpl", Role.TEACHER));
        other = userRepository.save(new User("tpl-alt-" + n + "@scoala.ro", "Alt Prof", Role.TEACHER));
        Quiz q = new Quiz("Fracții " + n, null);
        q.ownedBy(teacher.getId());
        q.changeTimeLimit(45);
        quiz = quizRepository.save(q);
        QuizItem item = itemRepository.save(new QuizItem(quiz, 0, QuizItemType.SINGLE_CHOICE, "1/2+1/2", 2, null));
        optionRepository.save(new QuizOption(item, 0, "1", true));
        itemRepository.save(new QuizItem(quiz, 1, QuizItemType.OPEN, "Rezolvă", 3, null));
    }

    private RequestPostProcessor as(User u) {
        return user(u.getEmail()).authorities(() -> "ROLE_TEACHER", () -> "STATUS_ACTIVE");
    }

    private long created(String body) {
        return ((Number) JsonPath.read(body, "$.id")).longValue();
    }

    @Test
    void aTemplateStaysOutOfTheListCannotBePublishedAndMakesDraftTestsWithItsQuestions() throws Exception {
        long templateId = created(mockMvc.perform(post("/api/admin/quizzes/" + quiz.getId() + "/template")
                        .with(as(teacher)).with(csrf()))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString());

        mockMvc.perform(get("/api/admin/quizzes").with(as(teacher)))
                .andExpect(jsonPath("$[*].id", hasItem((int) (long) quiz.getId())))
                .andExpect(jsonPath("$[*].id", not(hasItem((int) templateId))));
        mockMvc.perform(get("/api/admin/quizzes/templates").with(as(teacher)))
                .andExpect(jsonPath("$[?(@.id == " + templateId + ")].questions").value(hasItem(2)))
                .andExpect(jsonPath("$[?(@.key == 'EN_MOCK')].timeLimitMinutes").value(hasItem(120)));
        mockMvc.perform(post("/api/admin/quizzes/" + templateId + "/publish").with(as(teacher)).with(csrf()))
                .andExpect(status().isBadRequest());

        long testId = created(mockMvc.perform(post("/api/admin/quizzes/from-template/" + templateId).with(as(teacher)).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"title\":\"Fracții — varianta B\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("DRAFT"))
                .andExpect(jsonPath("$.timeLimitMinutes").value(45))
                .andReturn().getResponse().getContentAsString());
        List<QuizItem> items = itemRepository.findByQuizIdOrderByPosition(testId);
        assertThat(items).extracting(QuizItem::getStatement).containsExactly("1/2+1/2", "Rezolvă");
        assertThat(optionRepository.findByItemIdOrderByPosition(items.get(0).getId())).hasSize(1);
        assertThat(quizRepository.findById(testId).orElseThrow().isTemplate()).isFalse();

        // another teacher cannot use it
        mockMvc.perform(post("/api/admin/quizzes/from-template/" + templateId).with(as(other)).with(csrf()))
                .andExpect(status().isNotFound());
        mockMvc.perform(delete("/api/admin/quizzes/templates/" + templateId).with(as(teacher)).with(csrf()))
                .andExpect(status().isNoContent());
        assertThat(quizRepository.findById(templateId)).isEmpty();
    }

    @Test
    void aBuiltInTemplateMakesAnEmptyDraftWithItsSettings() throws Exception {
        ro.mathlms.content.SchoolClass cls = new ro.mathlms.content.SchoolClass("Clasa tpl " + System.nanoTime(), null);
        cls.assignTeacher(teacher.getId());
        cls = classRepository.save(cls);
        // a teacher's test needs a class
        mockMvc.perform(post("/api/admin/quizzes/from-preset/EN_MOCK").with(as(teacher)).with(csrf()))
                .andExpect(status().isBadRequest());
        long id = created(mockMvc.perform(post("/api/admin/quizzes/from-preset/EN_MOCK").with(as(teacher)).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"schoolClassId\":" + cls.getId() + "}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.timeLimitMinutes").value(120))
                .andExpect(jsonPath("$.maxAttempts").value(1))
                .andReturn().getResponse().getContentAsString());
        Quiz made = quizRepository.findById(id).orElseThrow();
        assertThat(made.isTrackFocusLoss()).isTrue();
        assertThat(made.getTeacherId()).isEqualTo(teacher.getId());
        mockMvc.perform(post("/api/admin/quizzes/from-preset/NOPE").with(as(teacher)).with(csrf()))
                .andExpect(status().isNotFound());
    }
}
