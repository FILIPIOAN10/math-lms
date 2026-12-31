package ro.mathlms.quiz;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.quiz.StudentQuizDtos.StartedAttemptDto;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** „Întrebarea asta e greșită" on real Postgres: who may say it, what the teacher sees, and how it is closed. */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(properties = {"app.quiz.expiry-job.initial-delay-ms=3600000", "app.quiz.expiry-job.interval-ms=3600000"})
@AutoConfigureMockMvc
class ItemFlagsIntegrationTest {

    private static final List<SimpleGrantedAuthority> STUDENT =
            List.of(new SimpleGrantedAuthority("ROLE_STUDENT"), new SimpleGrantedAuthority("STATUS_ACTIVE"));

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private UserRepository userRepository;
    @Autowired private QuizRepository quizRepository;
    @Autowired private QuizItemRepository itemRepository;
    @Autowired private QuizOptionRepository optionRepository;
    @Autowired private QuizAttemptService attemptService;
    @Autowired private ItemFlags flags;

    private User ana;
    private User ion;
    private User prof;
    private User otherProf;
    private Quiz quiz;
    private QuizItem item;

    @BeforeEach
    void setUp() {
        String stamp = String.valueOf(System.nanoTime());
        ana = userRepository.save(new User("ana.f" + stamp + "@scoala.ro", "Ana", Role.STUDENT));
        ion = userRepository.save(new User("ion.f" + stamp + "@scoala.ro", "Ion", Role.STUDENT));
        prof = userRepository.save(new User("prof.f" + stamp + "@scoala.ro", "Prof", Role.TEACHER));
        otherProf = userRepository.save(new User("alt.f" + stamp + "@scoala.ro", "Alt Prof", Role.TEACHER));
        quiz = new Quiz("Fracții " + stamp, null);
        quiz.ownedBy(prof.getId());
        quiz.limitAttempts(1);
        quiz.publish();
        quiz = quizRepository.save(quiz);
        item = itemRepository.save(new QuizItem(quiz, 0, QuizItemType.SINGLE_CHOICE, "Cât face $2+2$?", 5, null));
        optionRepository.save(new QuizOption(item, 0, "5", true));
        optionRepository.save(new QuizOption(item, 1, "4", false));
    }

    private Long start(User student) {
        StartedAttemptDto attempt = attemptService.startAttempt(quiz.getId(), student.getEmail(), AttemptMode.TEST);
        return attempt.attemptId();
    }

    private Long handIn(User student) {
        Long attempt = start(student);
        attemptService.submit(attempt, student.getEmail());
        return attempt;
    }

    private static RequestPostProcessor as(User student) {
        return user(student.getEmail()).authorities(STUDENT);
    }

    private static RequestPostProcessor teacher(User teacher) {
        return user(teacher.getEmail()).roles("TEACHER");
    }

    private ResultActions flag(User student, String body) throws Exception {
        return mockMvc.perform(post("/api/quiz/items/" + item.getId() + "/flag").with(as(student)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private List<JsonNode> pending(User teacher) throws Exception {
        JsonNode rows = objectMapper.readTree(mockMvc.perform(get("/api/admin/item-flags").with(teacher(teacher)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        return rows.valueStream().filter(r -> r.get("itemId").asLong() == item.getId()).toList();
    }

    private boolean flaggedInResult(Long attempt, User student) throws Exception {
        return objectMapper.readTree(mockMvc.perform(get("/api/quiz/attempts/" + attempt + "/result").with(as(student)))
                        .andExpect(status().isOk()).andReturn().getResponse().getContentAsString())
                .get("items").get(0).get("flagged").asBoolean();
    }

    @Test
    void theTeacherSeesHowManyStudentsSayItAndWhyAndASecondTimeChangesNothing() throws Exception {
        Long anaAttempt = handIn(ana);
        Long ionAttempt = handIn(ion);

        flag(ana, "{\"reason\":\"WRONG_KEY\",\"note\":\"  E 4, nu 5.  \"}").andExpect(status().isNoContent());
        flag(ana, "{\"reason\":\"TYPO\",\"note\":\"altceva\"}").andExpect(status().isNoContent());
        assertThat(flaggedInResult(anaAttempt, ana)).isTrue();
        assertThat(flaggedInResult(ionAttempt, ion)).isFalse();
        flag(ion, "{\"reason\":\"WRONG_KEY\",\"note\":\" \"}").andExpect(status().isNoContent());

        List<JsonNode> rows = pending(prof);
        assertThat(rows).hasSize(1);
        JsonNode row = rows.getFirst();
        assertThat(row.get("students").asInt()).isEqualTo(2);
        assertThat(row.get("quizId").asLong()).isEqualTo(quiz.getId());
        assertThat(row.get("type").asString()).isEqualTo("SINGLE_CHOICE");
        assertThat(row.get("reasons").toString()).isEqualTo("[{\"reason\":\"WRONG_KEY\",\"students\":2}]");
        assertThat(row.get("notes").toString()).isEqualTo("[\"E 4, nu 5.\"]");
    }

    @Test
    void onlyAStudentWhoHandedTheTestInMaySayIt() throws Exception {
        flag(ana, "{\"reason\":\"UNCLEAR\"}").andExpect(status().isNotFound());
        start(ana); // still writing it
        flag(ana, "{\"reason\":\"UNCLEAR\"}").andExpect(status().isNotFound());

        assertThat(pending(prof)).isEmpty();
    }

    @Test
    void aMissingReasonOrATooLongNoteIsRefused() throws Exception {
        handIn(ana);

        flag(ana, "{}").andExpect(status().isBadRequest());
        flag(ana, "{\"reason\":\"TYPO\",\"note\":\"" + "a".repeat(301) + "\"}").andExpect(status().isBadRequest());
    }

    @Test
    void onlyTheTestsTeacherSeesAndClosesThem() throws Exception {
        Long attempt = handIn(ana);
        flag(ana, "{\"reason\":\"FIGURE\"}").andExpect(status().isNoContent());

        assertThat(pending(otherProf)).isEmpty();
        mockMvc.perform(delete("/api/admin/item-flags/" + item.getId()).with(teacher(otherProf)).with(csrf()))
                .andExpect(status().is4xxClientError());
        assertThat(pending(prof)).hasSize(1);

        mockMvc.perform(delete("/api/admin/item-flags/" + item.getId()).with(teacher(prof)).with(csrf()))
                .andExpect(status().isNoContent());
        assertThat(pending(prof)).isEmpty();
        assertThat(flaggedInResult(attempt, ana)).isFalse();
    }

    @Test
    void aStudentsOwnFlagsAreExportedAndErased() throws Exception {
        handIn(ana);
        flag(ana, "{\"reason\":\"UNCLEAR\",\"note\":\"Nu înțeleg.\"}").andExpect(status().isNoContent());

        assertThat(flags.ofStudent(ana.getId())).singleElement()
                .satisfies(f -> assertThat(f.note()).isEqualTo("Nu înțeleg."));
        flags.deleteForStudent(ana.getId());
        assertThat(flags.ofStudent(ana.getId())).isEmpty();
    }
}
