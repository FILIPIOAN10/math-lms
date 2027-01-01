package ro.mathlms.feedback;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.gdpr.GdprErasureService;
import ro.mathlms.gdpr.GdprExportService;
import ro.mathlms.notification.NotificationService;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;
import tools.jackson.databind.ObjectMapper;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipInputStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class FeedbackIntegrationTest {

    @Autowired private MockMvc mvc;
    @Autowired private ObjectMapper json;
    @Autowired private UserRepository users;
    @Autowired private FeedbackRepository repository;
    @Autowired private NotificationService notifications;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private GdprExportService exports;
    @Autowired private GdprErasureService erasure;

    private User ana;
    private User admin;

    @BeforeEach
    void setUp() {
        repository.deleteAll();
        ana = account("ana", Role.STUDENT);
        admin = account("admin", Role.ADMIN);
    }

    private User account(String name, Role role) {
        return users.save(new User(name + System.nanoTime() + "@scoala.ro", name + " Pop", role));
    }

    private static RequestPostProcessor as(User who) {
        return user(who.getEmail()).authorities(() -> "ROLE_" + who.getRole().name(), () -> "STATUS_ACTIVE");
    }

    private ResultActions send(User who, String message, String page) throws Exception {
        return mvc.perform(post("/api/feedback").with(as(who)).with(csrf()).header("User-Agent", "Phone browser")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("message", message, "page", page))));
    }

    private ResultActions mark(User who, long id, String status) throws Exception {
        return mvc.perform(patch("/api/admin/feedback/" + id).with(as(who)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"status\": \"" + status + "\"}"));
    }

    @Test
    void theAdminReadsWhatAStudentWroteAndTicksItOff() throws Exception {
        send(ana, "  Nu merge poza.  ", "/quizzes?token=secret").andExpect(status().isCreated());

        mvc.perform(get("/api/admin/feedback?status=NEW").with(as(admin))).andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].message").value("Nu merge poza."))
                .andExpect(jsonPath("$[0].author").value("Ana Pop"))
                .andExpect(jsonPath("$[0].role").value("STUDENT"))
                .andExpect(jsonPath("$[0].page").value("/quizzes"))
                .andExpect(jsonPath("$[0].userAgent").value("Phone browser"));

        long id = repository.findAll().getFirst().getId();
        mark(admin, id, "RESOLVED").andExpect(status().isOk()).andExpect(jsonPath("$.status").value("RESOLVED"));
        mvc.perform(get("/api/admin/feedback?status=NEW").with(as(admin))).andExpect(jsonPath("$", hasSize(0)));
        mvc.perform(get("/api/admin/feedback").with(as(admin))).andExpect(jsonPath("$", hasSize(1)));
        mark(admin, id, "LOST").andExpect(status().isBadRequest());
        mark(admin, id + 1000, "RESOLVED").andExpect(status().isNotFound());
    }

    private List<String> newMessageBells(User who) {
        return jdbc.queryForList("select title || ' ' || body || ' ' || link from notifications where user_id = ? and type = 'FEEDBACK_NEW'",
                String.class, who.getId());
    }

    @Test
    void aNewMessageRingsTheAdminsWithoutItsWordsOrItsAuthor() throws Exception {
        admin.verifyEmail();
        admin.approve(Role.ADMIN);
        users.save(admin);
        User prof = account("prof", Role.TEACHER);

        send(ana, "Nu merge poza.", "/quizzes").andExpect(status().isCreated());
        assertThat(newMessageBells(admin)).singleElement().asString()
                .endsWith("/admin/feedback").doesNotContain("Nu merge poza").doesNotContain("ana Pop");
        assertThat(newMessageBells(prof)).isEmpty();

        send(admin, "Notă pentru mine.", "/").andExpect(status().isCreated());
        assertThat(newMessageBells(admin)).as("nobody is told about their own message").hasSize(1);
    }

    @Test
    void onlyTheAdminReadsThem() throws Exception {
        send(ana, "Ceva", "/");
        long id = repository.findAll().getFirst().getId();
        for (User other : new User[] {ana, account("prof", Role.TEACHER), account("mama", Role.PARENT)}) {
            mvc.perform(get("/api/admin/feedback").with(as(other))).andExpect(status().isForbidden());
            mark(other, id, "RESOLVED").andExpect(status().isForbidden());
        }
    }

    @Test
    void anEmptyOrEndlessMessageIsRefused() throws Exception {
        send(ana, "   ", "/").andExpect(status().isBadRequest());
        send(ana, "m".repeat(2001), "/").andExpect(status().isBadRequest());
        send(ana, "m".repeat(2000), "/").andExpect(status().isCreated());
    }

    @Test
    void theMessageIsInTheExportAndGoesWithTheAccount() throws Exception {
        User dan = account("dan", Role.STUDENT);
        send(ana, "Nu merge poza.", "/quizzes");
        send(dan, "Altceva.", "/");

        assertThat(manifest(ana)).contains("Nu merge poza.").contains("/quizzes").doesNotContain("Altceva.");

        erasure.removeStudent(ana.getId());
        assertThat(repository.findAll()).extracting(Feedback::getMessage).containsExactly("Altceva.");
    }

    private ResultActions reply(User who, long id, String text) throws Exception {
        return mvc.perform(post("/api/admin/feedback/" + id + "/reply").with(as(who)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(Map.of("reply", text))));
    }

    private ResultActions mine(User who) throws Exception {
        return mvc.perform(get("/api/feedback/mine").with(as(who))).andExpect(status().isOk());
    }

    @Test
    void onlyTheAuthorReadsTheAnswerAndIsToldAboutIt() throws Exception {
        User dan = account("dan", Role.STUDENT);
        send(ana, "Nu merge poza.", "/quizzes");
        send(dan, "Altceva.", "/");
        long id = repository.findByUserIdOrderById(ana.getId()).getFirst().getId();
        mine(ana).andExpect(jsonPath("$", hasSize(1))).andExpect(jsonPath("$[0].reply").value(nullValue()));

        reply(admin, id, "  Am reparat, încearcă din nou. ").andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("RESOLVED"))
                .andExpect(jsonPath("$.reply").value("Am reparat, încearcă din nou."));

        mine(ana).andExpect(jsonPath("$[0].message").value("Nu merge poza."))
                .andExpect(jsonPath("$[0].reply").value("Am reparat, încearcă din nou."))
                .andExpect(jsonPath("$[0].repliedAt").isNotEmpty())
                .andExpect(jsonPath("$[0].userAgent").doesNotExist());
        mine(dan).andExpect(jsonPath("$", hasSize(1))).andExpect(jsonPath("$[0].reply").value(nullValue()));
        assertThat(notifications.allOf(ana.getId())).extracting(n -> n.type() + " " + n.link())
                .containsExactly("FEEDBACK_REPLY /account#pareri");
        assertThat(notifications.allOf(dan.getId())).isEmpty();
        assertThat(manifest(ana)).contains("Am reparat, încearcă din nou.");
    }

    @Test
    void onlyTheAdminAnswersAndNotWithNothing() throws Exception {
        send(ana, "Ceva", "/");
        long id = repository.findAll().getFirst().getId();
        for (User other : new User[] {ana, account("prof", Role.TEACHER), account("mama", Role.PARENT)}) {
            reply(other, id, "Eu răspund").andExpect(status().isForbidden());
        }
        reply(admin, id, "  ").andExpect(status().isBadRequest());
        reply(admin, id, "r".repeat(2001)).andExpect(status().isBadRequest());
        reply(admin, id + 1000, "Bună").andExpect(status().isNotFound());
        assertThat(repository.findById(id).orElseThrow().getReply()).isNull();
    }

    @Test
    void aMessageWhoseAuthorIsGoneIsAnsweredWithoutTellingAnybody() throws Exception {
        send(ana, "Ceva", "/");
        long id = repository.findAll().getFirst().getId();
        jdbc.update("update feedback set user_id = null where id = ?", id);
        reply(admin, id, "Gata.").andExpect(status().isOk()).andExpect(jsonPath("$.author").value(nullValue()));
    }

    private String manifest(User who) throws Exception {
        try (ZipInputStream zip = new ZipInputStream(new ByteArrayInputStream(exports.exportZip(who.getEmail())))) {
            assertThat(zip.getNextEntry().getName()).isEqualTo("manifest.json");
            return new String(zip.readAllBytes(), StandardCharsets.UTF_8);
        }
    }
}
