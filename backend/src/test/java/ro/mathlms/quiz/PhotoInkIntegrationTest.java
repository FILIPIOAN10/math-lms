package ro.mathlms.quiz;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.util.Base64;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** The teacher writes on a student's photo: kept for the teacher at once, shown to the student with the final grade. */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class PhotoInkIntegrationTest {

    private static final byte[] PNG = Base64.getDecoder().decode(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==");
    private static final String CIRCLE =
            "{\"lines\": [{\"color\": \"#dc2626\", \"size\": 0.004, \"points\": [[0.1, 0.2, 0.5], [0.3, 0.4, 0.5]]}]}";

    @Autowired private MockMvc mvc;
    @Autowired private ObjectMapper json;
    @Autowired private UserRepository users;
    @Autowired private QuizRepository quizzes;
    @Autowired private QuizItemRepository items;
    @Autowired private JdbcTemplate jdbc;

    private User ana;
    private User prof;
    private QuizItem open;
    private long attemptId;
    private long photoId;

    @BeforeEach
    void setUp() throws Exception {
        ana = account("ana", Role.STUDENT);
        prof = account("prof", Role.TEACHER);
        Quiz quiz = new Quiz("Teză " + System.nanoTime(), null);
        quiz.ownedBy(prof.getId());
        quiz.publish();
        quiz = quizzes.save(quiz);
        open = items.save(new QuizItem(quiz, 0, QuizItemType.OPEN, "Rezolvă", 10, null));
        attemptId = body(post("/api/quiz/quizzes/" + quiz.getId() + "/attempts"), ana).get("attemptId").asLong();
        photoId = json.readTree(mvc.perform(multipart("/api/quiz/attempts/" + attemptId + "/responses/" + open.getId() + "/photo")
                        .file(new MockMultipartFile("file", "a.png", "image/png", PNG)).with(as(ana)).with(csrf()))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString()).get("photoIds").get(0).asLong();
    }

    private User account(String name, Role role) {
        return users.save(new User(name + System.nanoTime() + "@scoala.ro", name, role));
    }

    private static RequestPostProcessor as(User who) {
        return user(who.getEmail()).authorities(() -> "ROLE_" + who.getRole().name(), () -> "STATUS_ACTIVE");
    }

    private JsonNode body(org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder request, User who)
            throws Exception {
        return json.readTree(mvc.perform(request.with(as(who)).with(csrf())).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
    }

    private void handIn() throws Exception {
        mvc.perform(post("/api/quiz/attempts/" + attemptId + "/submit").with(as(ana)).with(csrf())).andExpect(status().isOk());
    }

    private ResultActions write(User who, long photo, String lines) throws Exception {
        return mvc.perform(put("/api/admin/quiz/attempts/" + attemptId + "/responses/" + open.getId() + "/photos/" + photo + "/ink")
                .with(as(who)).with(csrf()).contentType(MediaType.APPLICATION_JSON).content(lines));
    }

    private void teacherDoes(String action, String content) throws Exception {
        var request = content == null ? post("/api/admin/quiz/attempts/" + attemptId + action)
                : put("/api/admin/quiz/attempts/" + attemptId + action).contentType(MediaType.APPLICATION_JSON).content(content);
        mvc.perform(request.with(as(prof)).with(csrf())).andExpect(status().isNoContent());
    }

    private JsonNode seenByStudent() throws Exception {
        return body(get("/api/quiz/attempts/" + attemptId + "/result"), ana).get("items").get(0).get("photoInk");
    }

    private JsonNode seenByTeacher() throws Exception {
        return body(get("/api/admin/quiz/attempts/" + attemptId), prof).get("items").get(0).get("photoInk");
    }

    private List<String> journal() {
        return jdbc.queryForList("SELECT details FROM admin_audit_log WHERE action = 'ANSWER_GRADED' AND entity_id = ? ORDER BY id",
                String.class, attemptId);
    }

    @Test
    void theStudentSeesTheLinesOnlyWithTheFinalGrade() throws Exception {
        handIn();
        write(prof, photoId, CIRCLE).andExpect(status().isNoContent());

        assertThat(seenByTeacher().get(String.valueOf(photoId)).get(0).get("points").size()).isEqualTo(2);
        assertThat(seenByStudent().isEmpty()).isTrue();

        teacherDoes("/responses/" + open.getId() + "/grade", "{\"points\": 7}");
        teacherDoes("/mark-graded", null);
        assertThat(seenByStudent().get(String.valueOf(photoId)).get(0).get("color").asString()).isEqualTo("#dc2626");
        write(prof, photoId, CIRCLE).andExpect(status().isBadRequest()); // final: first reopened, like the points

        teacherDoes("/reopen", null);
        assertThat(seenByStudent().isEmpty()).isTrue();
    }

    @Test
    void theJournalSaysWhenAPageIsWrittenOnAndWhenItIsWiped() throws Exception {
        handIn();
        write(prof, photoId, CIRCLE);
        write(prof, photoId, CIRCLE.replace("0.004", "0.008"));
        write(prof, photoId, "{\"lines\": []}").andExpect(status().isNoContent());

        assertThat(seenByTeacher().isEmpty()).isTrue();
        assertThat(journal()).containsExactly("scris pe poză, pagina 1", "șters ce era scris pe poză, pagina 1");
    }

    @Test
    void nobodyElseWritesOnIt() throws Exception {
        write(prof, photoId, CIRCLE).andExpect(status().isBadRequest()); // not handed in yet
        handIn();

        write(account("altprof", Role.TEACHER), photoId, CIRCLE).andExpect(status().isNotFound());
        write(ana, photoId, CIRCLE).andExpect(status().isForbidden());
        write(prof, photoId + 1000, CIRCLE).andExpect(status().isNotFound());
        write(prof, photoId, CIRCLE.replace("0.1", "1.1")).andExpect(status().isBadRequest());
        assertThat(seenByTeacher().isEmpty()).isTrue();
    }
}
