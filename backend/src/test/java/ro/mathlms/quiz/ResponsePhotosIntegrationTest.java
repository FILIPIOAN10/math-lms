package ro.mathlms.quiz;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * S2 on real Postgres, over HTTP: an open answer takes up to 5 pages, each served by its id to the student and the
 * teacher (never to another student), one can be taken off or photographed again while the attempt is open, the result
 * lists them in order.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class ResponsePhotosIntegrationTest {

    private static final List<SimpleGrantedAuthority> STUDENT =
            List.of(new SimpleGrantedAuthority("ROLE_STUDENT"), new SimpleGrantedAuthority("STATUS_ACTIVE"));
    /** The smallest valid PNG (1x1): the service only checks the declared type, the browser shows it. */
    private static final byte[] PNG = java.util.Base64.getDecoder().decode(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==");

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private UserRepository userRepository;
    @Autowired private QuizRepository quizRepository;
    @Autowired private QuizItemRepository itemRepository;

    private User student;
    private User other;
    private Quiz quiz;
    private QuizItem open;
    private long attemptId;

    @BeforeEach
    void setUp() throws Exception {
        String stamp = String.valueOf(System.nanoTime());
        student = userRepository.save(new User("elev-" + stamp + "@scoala.ro", "Ana", Role.STUDENT));
        other = userRepository.save(new User("altul-" + stamp + "@scoala.ro", "Altul", Role.STUDENT));
        quiz = new Quiz("Teză " + stamp, null);
        quiz.publish();
        quiz = quizRepository.save(quiz);
        open = itemRepository.save(new QuizItem(quiz, 0, QuizItemType.OPEN, "Rezolvă", 10, null));
        attemptId = start(student);
    }

    private long start(User u) throws Exception {
        String started = mockMvc.perform(post("/api/quiz/quizzes/" + quiz.getId() + "/attempts").with(as(u)).with(csrf()))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(started).get("attemptId").asLong();
    }

    private RequestPostProcessor as(User u) {
        return user(u.getEmail()).authorities(STUDENT);
    }

    private ResultActions upload(String name) throws Exception {
        return send(student, attemptId, name, "");
    }

    private ResultActions retake(long photoId) throws Exception {
        return send(student, attemptId, "din-nou.png", "?replaces=" + photoId);
    }

    private ResultActions send(User by, long attempt, String name, String query) throws Exception {
        return mockMvc.perform(multipart("/api/quiz/attempts/" + attempt + "/responses/" + open.getId() + "/photo" + query)
                .file(new MockMultipartFile("file", name, "image/png", PNG)).with(as(by)).with(csrf()));
    }

    private List<Long> ids(ResultActions result) throws Exception {
        JsonNode body = objectMapper.readTree(result.andReturn().getResponse().getContentAsString());
        List<Long> ids = new ArrayList<>();
        body.get("photoIds").forEach(id -> ids.add(id.asLong()));
        return ids;
    }

    private String photoPath(long photoId) {
        return "/api/quiz/attempts/" + attemptId + "/responses/" + open.getId() + "/photos/" + photoId;
    }

    @Test
    void upToFivePagesEachServedByIdAndOneCanBeTakenOff() throws Exception {
        List<Long> after = List.of();
        for (int page = 1; page <= ItemResponse.MAX_PHOTOS; page++) {
            after = ids(upload("pagina" + page + ".png").andExpect(status().isOk()));
        }
        assertThat(after).hasSize(5).isSorted();
        upload("pagina6.png").andExpect(status().isBadRequest());

        // the student and the teacher see a page; another student gets the same 404 as for nothing
        mockMvc.perform(get(photoPath(after.get(1))).with(as(student))).andExpect(status().isOk());
        mockMvc.perform(get("/api/admin/quiz/attempts/" + attemptId + "/responses/" + open.getId() + "/photos/" + after.get(1))
                .with(user("prof@scoala.ro").roles("ADMIN"))).andExpect(status().isOk());
        mockMvc.perform(get(photoPath(after.get(1))).with(as(other))).andExpect(status().isNotFound());

        // take page 2 off: the rest stay, in order, and it is gone
        List<Long> left = ids(mockMvc.perform(delete(photoPath(after.get(1))).with(as(student)).with(csrf()))
                .andExpect(status().isOk()));
        assertThat(left).containsExactly(after.get(0), after.get(2), after.get(3), after.get(4));
        mockMvc.perform(get(photoPath(after.get(1))).with(as(student))).andExpect(status().isNotFound());
        mockMvc.perform(delete(photoPath(after.get(0))).with(as(other)).with(csrf())).andExpect(status().isNotFound());
    }

    @Test
    void aPageTakenAgainKeepsItsPlaceEvenWithFivePages() throws Exception {
        List<Long> pages = List.of();
        for (int page = 1; page <= ItemResponse.MAX_PHOTOS; page++) {
            pages = ids(upload("pagina" + page + ".png"));
        }

        List<Long> after = ids(retake(pages.get(1)).andExpect(status().isOk()));

        assertThat(after).containsExactly(pages.get(0), after.get(1), pages.get(2), pages.get(3), pages.get(4));
        assertThat(after.get(1)).isGreaterThan(pages.get(4));
        mockMvc.perform(get(photoPath(after.get(1))).with(as(student))).andExpect(status().isOk());
        mockMvc.perform(get(photoPath(pages.get(1))).with(as(student))).andExpect(status().isNotFound());

        // the teacher gets the pages in the same order
        mockMvc.perform(post("/api/quiz/attempts/" + attemptId + "/submit").with(as(student)).with(csrf()))
                .andExpect(status().isOk());
        String result = mockMvc.perform(get("/api/quiz/attempts/" + attemptId + "/result").with(as(student)))
                .andReturn().getResponse().getContentAsString();
        List<Long> handedIn = new ArrayList<>();
        objectMapper.readTree(result).get("items").get(0).get("photoIds").forEach(id -> handedIn.add(id.asLong()));
        assertThat(handedIn).isEqualTo(after);
    }

    @Test
    void takingAgainAPageThatIsNotThisAnswersAddsAPageAndLeavesTheOtherAlone() throws Exception {
        long othersAttempt = start(other);
        long othersPhoto = ids(send(other, othersAttempt, "a.png", "")).getFirst();
        List<Long> mine = ids(upload("a.png"));

        assertThat(ids(retake(othersPhoto).andExpect(status().isOk()))).hasSize(2).startsWith(mine.getFirst());

        mockMvc.perform(get("/api/quiz/attempts/" + othersAttempt + "/responses/" + open.getId() + "/photos/" + othersPhoto)
                .with(as(other))).andExpect(status().isOk());
    }

    @Test
    void theHandedInPaperListsThePagesAndTheyCanNoLongerChange() throws Exception {
        List<Long> pages = new ArrayList<>(ids(upload("a.png")));
        pages = ids(upload("b.png"));
        mockMvc.perform(post("/api/quiz/attempts/" + attemptId + "/submit").with(as(student)).with(csrf()))
                .andExpect(status().isOk());

        String result = mockMvc.perform(get("/api/quiz/attempts/" + attemptId + "/result").with(as(student)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        JsonNode item = objectMapper.readTree(result).get("items").get(0);
        assertThat(item.get("photoUploaded").asBoolean()).isTrue();
        assertThat(item.get("photoIds").size()).isEqualTo(2);
        assertThat(item.get("photoIds").get(0).asLong()).isEqualTo(pages.get(0));

        // once handed in, nothing is added or taken off
        upload("c.png").andExpect(status().is4xxClientError());
        mockMvc.perform(delete(photoPath(pages.get(0))).with(as(student)).with(csrf())).andExpect(status().is4xxClientError());
    }
}
