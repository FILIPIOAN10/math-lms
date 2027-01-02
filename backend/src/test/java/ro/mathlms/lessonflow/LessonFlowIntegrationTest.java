package ro.mathlms.lessonflow;

import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.ingest.ExtractionException;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ObjectNode;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The lesson flow on real Postgres, with the model replaced by prepared answers: written, checked, corrected, saved as
 * a draft, then waiting for the teacher; stopped and gone on without asking the model again for what it already did.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(properties = {"app.lesson-flow.enabled=true", "app.lesson-flow.daily-call-limit=4"})
@AutoConfigureMockMvc
class LessonFlowIntegrationTest {

    /** More than 64 KB: what a real chapter's state weighs. */
    private static final String LONG = "Un text lung. ".repeat(9000);

    @Autowired private MockMvc mockMvc;
    @Autowired private UserRepository userRepository;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private LessonFlowService service;
    @MockitoBean private LessonModel model;

    private final Deque<Object> answers = new ArrayDeque<>();
    /** What the model was asked, oldest first. */
    private final List<String> asked = new ArrayList<>();
    private RequestPostProcessor teacher;
    private long chapter;
    private String source;

    private static RequestPostProcessor as(User u) {
        return user(u.getEmail()).authorities(new SimpleGrantedAuthority("ROLE_" + u.getRole()),
                new SimpleGrantedAuthority("STATUS_ACTIVE"));
    }

    @BeforeEach
    void setUp() throws Exception {
        String stamp = String.valueOf(System.nanoTime());
        teacher = as(userRepository.save(new User("prof." + stamp + "@scoala.ro", "Prof", Role.ADMIN)));
        chapter = jdbc.queryForObject("INSERT INTO en_chapters (code, title, area, position, lesson_published) VALUES "
                + "(?, 'Adunarea', 'ALGEBRA', 999, TRUE) RETURNING id", Long.class, "L" + stamp.substring(stamp.length() - 7));
        source = "EX-" + jdbc.queryForObject("INSERT INTO en_chapter_examples (chapter_id, statement, solution, position) "
                + "VALUES (?, 'Calculează 2 + 3.', '2 + 3 = 5', 0) RETURNING id", Long.class, chapter);
        jdbc.update("DELETE FROM ai_usage WHERE feature = 'LESSONS'");
        when(model.ask(any(), any(), any())).thenAnswer(call -> {
            asked.add(call.getArgument(1));
            Object answer = answers.removeFirst();
            if (answer instanceof ExtractionException failure) {
                throw failure;
            }
            jdbc.update("INSERT INTO ai_usage (feature, model, input_tokens, output_tokens, created_at) "
                    + "VALUES ('LESSONS', 'strong', 1, 1, now())");
            return new LessonModel.Answer((ObjectNode) answer, "strong");
        });
    }

    @AfterEach
    void removeChapter() {
        jdbc.update("DELETE FROM en_chapters WHERE id = ?", chapter);
    }

    /** A lesson of two claims: the sum as given, and a long one. */
    private ObjectNode lesson(String text, String rhs) {
        ObjectNode lesson = ModelJson.JSON.createObjectNode();
        for (String section : List.of("prerequisites", "definitions", "formulas", "problem_types", "mistakes")) {
            lesson.putArray(section);
        }
        claim(lesson.putArray("idea").addObject(), text).withArray("checks").addObject().put("lhs", "2 + 3").put("rhs", rhs);
        claim(lesson.putArray("recap").addObject(), LONG);
        return lesson;
    }

    private ObjectNode claim(ObjectNode claim, String text) {
        claim.put("text", text).put("own", false).put("conflict", "").putArray("checks");
        claim.putArray("source_ids").add(source);
        return claim;
    }

    private static ObjectNode supported() {
        ObjectNode review = ModelJson.JSON.createObjectNode();
        for (String id : List.of("idea.1", "recap.1")) {
            review.withArray("reviews").addObject().put("claim_id", id).put("verdict", "supported")
                    .putNull("check_matches_text").put("reason", "").put("language", "");
        }
        review.putArray("missing");
        return review;
    }

    private ResultActions send(String path, String body) throws Exception {
        return mockMvc.perform(post("/api/admin/en-chapters/" + chapter + "/lesson-run" + path).with(teacher).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private ResultActions state() throws Exception {
        return mockMvc.perform(get("/api/admin/en-chapters/" + chapter + "/lesson-run").with(teacher))
                .andExpect(status().isOk());
    }

    private Map<String, Object> saved() {
        return jdbc.queryForMap("SELECT * FROM en_chapter_lessons WHERE chapter_id = ?", chapter);
    }

    private void approve() throws Exception {
        String url = "/api/en-chapters/" + chapter + "/written-lesson";
        String shown = JsonPath.read(mockMvc.perform(get(url).with(teacher)).andReturn().getResponse().getContentAsString(),
                "$.updatedAt");
        mockMvc.perform(post("/api/admin/en-chapters/" + chapter + "/written-lesson/approve").with(teacher).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"readYellow\": true, \"updatedAt\": \"" + shown + "\"}")).andExpect(status().isNoContent());
    }

    @Test
    void writesChecksAndWaitsForTheTeacherWhoApproves() throws Exception {
        state().andExpect(jsonPath("$.enabled").value(true)).andExpect(jsonPath("$.status").isEmpty());
        answers.addAll(List.of(lesson("Adunăm: $2 + 3 = 5$.", "5"), supported()));

        send("", "{}").andExpect(status().isAccepted());
        state().andExpect(jsonPath("$.status").value("QUEUED")).andExpect(jsonPath("$.step").value("write"));
        assertThat(service.processNext()).isTrue();

        state().andExpect(jsonPath("$.status").value("WAITING"));
        assertThat(asked).hasSize(2);
        assertThat(asked.getFirst()).contains("Calculează 2 + 3.", source);
        assertThat(saved()).containsEntry("status", "draft").containsEntry("red_count", 0).containsEntry("model", "strong");
        assertThat((String) saved().get("markdown")).contains("## Ideea pe scurt\n\nAdunăm: $2 + 3 = 5$.");
        JsonNode sources = ModelJson.JSON.readTree((String) saved().get("sources_json"));
        assertThat(sources.get(0).get("id").asString()).isEqualTo(source);
        assertThat(sources.get(0).get("label").asString()).isEqualTo("Model rezolvat de pe pagina capitolului");
        // the new draft is not what the teacher had shown
        assertThat(jdbc.queryForObject("SELECT lesson_published FROM en_chapters WHERE id = ?", Boolean.class, chapter)).isFalse();

        approve();

        state().andExpect(jsonPath("$.status").value("DONE"));
        assertThat(jdbc.queryForObject("SELECT state FROM lesson_runs WHERE chapter_id = ?", String.class, chapter)).isNull();
        assertThat(service.processNext()).isFalse();
        assertThat(asked).hasSize(2);
    }

    @Test
    void aWrongComputationGoesBackToTheModelOnceBeforeTheTeacherSeesIt() throws Exception {
        answers.addAll(List.of(lesson("Adunăm: $2 + 3 = 6$.", "6"), supported(), lesson("Tot $2 + 3 = 6$.", "6"), supported()));

        send("", "{}");
        service.processNext();

        assertThat(asked).hasSize(4);
        assertThat(asked.get(2)).contains("<draft>", "calcul greșit: 2 + 3 ≠ 6");
        // still wrong after the one correction: the teacher gets it flagged, and it cannot be approved
        assertThat(saved()).containsEntry("status", "flagged").containsEntry("red_count", 1);
        state().andExpect(jsonPath("$.status").value("WAITING"));
    }

    @Test
    void theTeachersRemarksGoBackToTheModelAndTheDraftIsReplaced() throws Exception {
        answers.addAll(List.of(lesson("Prima.", "5"), supported()));
        send("", "{}");
        send("/changes", "{\"remarks\": \"Mai simplu.\"}").andExpect(status().isConflict()); // it is not written yet
        service.processNext();

        send("/changes", "{\"remarks\": \"  \"}").andExpect(status().isBadRequest());
        answers.addAll(List.of(lesson("A doua.", "5"), supported()));
        send("/changes", "{\"remarks\": \"Mai simplu.\"}").andExpect(status().isAccepted());
        service.processNext();

        assertThat(asked).hasSize(4);
        assertThat(asked.get(2)).contains("\"id\":\"teacher\"", "Mai simplu.", "Prima.");
        assertThat((String) saved().get("markdown")).contains("A doua.").doesNotContain("Prima.");
        state().andExpect(jsonPath("$.status").value("WAITING"));
        approve();
        state().andExpect(jsonPath("$.status").value("DONE"));
        assertThat(asked).hasSize(4);
    }

    @Test
    void aStoppedRunGoesOnFromTheStepThatFailed() throws Exception {
        answers.addAll(List.of(lesson("Adunăm.", "5"), new ExtractionException("Google nu răspunde acum.")));
        send("", "{}");
        service.processNext();

        state().andExpect(jsonPath("$.status").value("FAILED")).andExpect(jsonPath("$.step").value("check"))
                .andExpect(jsonPath("$.error").value("Google nu răspunde acum."));
        assertThat(jdbc.queryForObject("SELECT count(*) FROM en_chapter_lessons WHERE chapter_id = ?", Long.class, chapter)).isZero();

        answers.add(supported());
        send("/continue", "{}").andExpect(status().isAccepted());
        service.processNext();

        assertThat(asked).hasSize(3); // the lesson was not written, nor paid for, a second time
        assertThat((String) saved().get("markdown")).contains("Adunăm.");
        state().andExpect(jsonPath("$.status").value("WAITING")).andExpect(jsonPath("$.error").isEmpty());
    }

    @Test
    void aFirstStepThatFailsCanBeTriedAgain() throws Exception {
        answers.addAll(List.of(new ExtractionException("Ocupat."), lesson("Adunăm.", "5"), supported()));
        send("", "{}");
        service.processNext();
        send("/continue", "{}").andExpect(status().isAccepted());
        service.processNext();

        state().andExpect(jsonPath("$.status").value("WAITING"));
    }

    @Test
    void aRestartStopsTheRunInsteadOfLeavingItAtWorkForever() throws Exception {
        send("", "{}");
        jdbc.update("UPDATE lesson_runs SET status = 'RUNNING', updated_at = now() - interval '1 day' WHERE chapter_id = ?", chapter);

        assertThat(service.recoverStuck()).isEqualTo(1);

        state().andExpect(jsonPath("$.status").value("FAILED")).andExpect(jsonPath("$.error").value(LessonFlowService.INTERRUPTED));
    }

    @Test
    void theDailyLimitStopsTheModel() throws Exception {
        jdbc.update("INSERT INTO ai_usage (feature, model, input_tokens, output_tokens, created_at) "
                + "SELECT 'LESSONS', 'strong', 1, 1, now() FROM generate_series(1, 4)");
        send("", "{}");
        service.processNext();

        assertThat(asked).isEmpty();
        state().andExpect(jsonPath("$.status").value("FAILED")).andExpect(jsonPath("$.error").value(LessonGraph.LIMIT));
    }

    @Test
    void aTextTheTeacherCorrectedIsNeverReplaced() throws Exception {
        answers.addAll(List.of(lesson("Adunăm.", "5"), supported(), lesson("Alta.", "5"), supported()));
        send("", "{}");
        service.processNext();
        send("/changes", "{\"remarks\": \"Altfel.\"}").andExpect(status().isAccepted());
        // corrected while the model works
        mockMvc.perform(put("/api/admin/en-chapters/" + chapter + "/written-lesson").with(teacher).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"markdown\": \"Textul meu.\"}")).andExpect(status().isNoContent());
        service.processNext();

        assertThat(saved()).containsEntry("markdown", "Textul meu.");
        state().andExpect(jsonPath("$.status").value("FAILED"))
                .andExpect(jsonPath("$.error").value(LessonGraph.CORRECTED_MEANWHILE));
        send("", "{}").andExpect(status().isConflict()).andExpect(content().string(containsString("corectat de tine")));
    }

    @Test
    void refusesASecondRunAChapterWithNoSourcesAndAnybodyButTheAdmin() throws Exception {
        send("", "{}").andExpect(status().isAccepted());
        send("", "{}").andExpect(status().isConflict());
        jdbc.update("DELETE FROM lesson_runs WHERE chapter_id = ?", chapter);
        jdbc.update("DELETE FROM en_chapter_examples WHERE chapter_id = ?", chapter);
        send("", "{}").andExpect(status().isConflict()).andExpect(content().string(LessonFlowService.NO_SOURCES));

        teacher = as(userRepository.save(new User("t" + System.nanoTime() + "@scoala.ro", "T", Role.TEACHER)));
        send("", "{}").andExpect(status().isForbidden());
    }
}
