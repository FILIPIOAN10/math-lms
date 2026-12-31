package ro.mathlms.feedback;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.gdpr.GdprErasureService;
import ro.mathlms.gdpr.GdprExportService;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;
import tools.jackson.databind.ObjectMapper;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.zip.ZipInputStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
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

    private String manifest(User who) throws Exception {
        try (ZipInputStream zip = new ZipInputStream(new ByteArrayInputStream(exports.exportZip(who.getEmail())))) {
            assertThat(zip.getNextEntry().getName()).isEqualTo("manifest.json");
            return new String(zip.readAllBytes(), StandardCharsets.UTF_8);
        }
    }
}
