package ro.mathlms.demo;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.consent.ConsentService;
import ro.mathlms.content.ContentInUseException;
import ro.mathlms.content.EnrollmentService;
import ro.mathlms.digest.TeacherDigestService;
import ro.mathlms.outbox.OutboxProcessor;
import ro.mathlms.storage.StorageProperties;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * „Clasă de probă" on real Postgres: made through the same services as a real class, out of everything that is about real
 * students, and gone without a trace.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class DemoClassIntegrationTest {

    /** The journal keeps what the teacher did; the rest of the tables must end as they began. */
    private static final Set<String> KEPT = Set.of("admin_audit_log", "flyway_schema_history");

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper json;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private UserRepository users;
    @Autowired private OutboxProcessor outbox;
    @Autowired private ConsentService consents;
    @Autowired private EnrollmentService enrollments;
    @Autowired private TeacherDigestService digests;
    @Autowired private StorageProperties storage;
    @MockitoBean private JavaMailSender mail;

    private User teacher;
    private User principal;
    private long school;

    @BeforeEach
    void aNewTeacher() {
        String stamp = String.valueOf(System.nanoTime());
        teacher = users.save(User.registerGoogle("g-" + stamp, "prof-proba-" + stamp + "@scoala.ro", "Prof Nou", Role.TEACHER));
        principal = users.save(User.registerGoogle("d-" + stamp, "dir-proba-" + stamp + "@scoala.ro", "Director", Role.PRINCIPAL));
        school = jdbc.queryForObject("insert into schools (name) values (?) returning id", Long.class, "Școala " + stamp);
        jdbc.update("update users set school_id = ? where id in (?, ?)", school, teacher.getId(), principal.getId());
    }

    @Test
    void theClassIsFullAndOnePaperWaits() throws Exception {
        long classId = create();

        JsonNode classes = read(get("/api/classes"), teacher);
        assertThat(classes.size()).isEqualTo(1);
        assertThat(classes.get(0).get("demo").asBoolean()).isTrue();
        assertThat(read(get("/api/admin/classes/" + classId + "/enrollments"), teacher).size()).isEqualTo(6);
        JsonNode waiting = read(get("/api/admin/quiz/attempts").param("status", "SUBMITTED"), teacher);
        assertThat(waiting.size()).isEqualTo(1);
        assertThat(waiting.get(0).get("studentName").asString()).isEqualTo("Florin Probă");
        JsonNode summary = read(get("/api/admin/classes/summary"), teacher).get(0);
        assertThat(summary.get("quizzes").asInt()).isEqualTo(1);
        assertThat(summary.get("average").asDouble()).isBetween(4.0, 9.0);

        mockMvc.perform(post("/api/admin/demo-class").with(as(teacher)).with(csrf())).andExpect(status().isConflict());
        mockMvc.perform(delete("/api/admin/classes/" + classId).param("withContents", "true").with(as(teacher)).with(csrf()))
                .andExpect(status().isConflict()); // it would leave the accounts behind
    }

    @Test
    void itStaysOutOfEverythingAboutRealStudents() throws Exception {
        long classId = create();
        List<Long> demo = jdbc.queryForList("select student_id from enrollments where school_class_id = ?", Long.class, classId);

        assertThat(read(get("/api/principal/classes"), principal).size()).isZero();
        assertThat(read(get("/api/admin/users").param("role", "STUDENT"), teacher).size()).isZero();
        assertThat(consents.list(Set.copyOf(demo))).isEmpty();
        assertThat(consents.list(null)).noneMatch(row -> demo.contains(row.studentId()));
        assertThat(digests.publish(teacher, LocalDate.of(2026, 12, 21))).isFalse(); // no class of their own yet
        assertThat(jdbc.queryForObject("select count(*) from notifications where user_id in (select student_id from enrollments"
                + " where school_class_id = ?) or user_id = ?", Long.class, classId, teacher.getId())).isZero();
        mockMvc.perform(post("/api/admin/classes/" + classId + "/invites").with(as(teacher)).with(csrf())
                .contentType("application/json").content("{}")).andExpect(status().is4xxClientError());

        // real and made-up students never share a class
        User real = users.save(new User("elev-real-" + System.nanoTime() + "@scoala.ro", "Elev Real", Role.STUDENT));
        assertThatThrownBy(() -> enrollments.enroll(classId, real.getId())).isInstanceOf(ContentInUseException.class);

        while (outbox.processBatch() > 0) {
            // whatever was queued, by this test or another, is sent or skipped now
        }
        verify(mail, never()).send(any(SimpleMailMessage.class));
    }

    @Test
    void deletingItLeavesNoTrace() throws Exception {
        Map<String, Long> before = rows();
        long files = photos();
        long classId = create();
        assertThat(photos()).isGreaterThan(files);
        // one student was taken out of the class meanwhile: they go too
        jdbc.update("delete from enrollments where id = (select min(id) from enrollments where school_class_id = ?)", classId);

        mockMvc.perform(delete("/api/admin/demo-class").with(as(teacher)).with(csrf())).andExpect(status().isNoContent());

        assertThat(rows()).isEqualTo(before);
        assertThat(photos()).isEqualTo(files);
        mockMvc.perform(delete("/api/admin/demo-class").with(as(teacher)).with(csrf())).andExpect(status().isNotFound());
        create(); // and it can be made again
    }

    private long create() throws Exception {
        String body = mockMvc.perform(post("/api/admin/demo-class").with(as(teacher)).with(csrf()))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return json.readTree(body).get("id").asLong();
    }

    private Map<String, Long> rows() {
        Map<String, Long> counts = new TreeMap<>();
        jdbc.queryForList("select table_name from information_schema.tables where table_schema = 'public'"
                + " and table_type = 'BASE TABLE'", String.class).stream().filter(t -> !KEPT.contains(t))
                .forEach(t -> counts.put(t, jdbc.queryForObject("select count(*) from \"" + t + "\"", Long.class)));
        return counts;
    }

    private long photos() throws Exception {
        Path dir = Path.of(storage.quizPhotosDir());
        if (!Files.exists(dir)) {
            return 0;
        }
        try (Stream<Path> stored = Files.list(dir)) {
            return stored.count();
        }
    }

    private JsonNode read(MockHttpServletRequestBuilder request, User by) throws Exception {
        return json.readTree(mockMvc.perform(request.with(as(by))).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
    }

    private static RequestPostProcessor as(User u) {
        return user(u.getEmail()).authorities(new SimpleGrantedAuthority("ROLE_" + u.getRole()),
                new SimpleGrantedAuthority("STATUS_ACTIVE"));
    }
}
