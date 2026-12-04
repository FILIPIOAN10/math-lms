package ro.mathlms.announcement;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.content.Enrollment;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.content.SchoolClass;
import ro.mathlms.content.SchoolClassRepository;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.time.Instant;
import java.time.temporal.ChronoUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 4.4 on real Postgres: the class's students and parents see an announcement (the parents only when it is meant for
 * them), another class's student does not, an expired one is gone, "Am citit" counts once, posting rings each reader,
 * and a teacher cannot write to a class that is not theirs.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class AnnouncementIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private UserRepository userRepository;
    @Autowired private SchoolClassRepository classRepository;
    @Autowired private EnrollmentRepository enrollmentRepository;
    @Autowired private JdbcTemplate jdbc;

    private String stamp;
    private User teacher;
    private User ana;
    private User parent;
    private User outsider;
    private SchoolClass klass;

    @BeforeEach
    void setUp() {
        stamp = String.valueOf(System.nanoTime());
        teacher = userRepository.save(new User("prof-" + stamp + "@scoala.ro", "Prof Ana", Role.TEACHER));
        parent = userRepository.save(new User("par-" + stamp + "@scoala.ro", "Părinte", Role.PARENT));
        User student = new User("ana-" + stamp + "@scoala.ro", "Ana Elev", Role.STUDENT);
        student.linkParent(parent);
        ana = userRepository.save(student);
        outsider = userRepository.save(new User("alt-" + stamp + "@scoala.ro", "Alt Elev", Role.STUDENT));
        SchoolClass c = new SchoolClass("8B " + stamp, null);
        c.assignTeacher(teacher.getId());
        klass = classRepository.save(c);
        enrollmentRepository.save(new Enrollment(ana, klass));
        SchoolClass other = classRepository.save(new SchoolClass("8C " + stamp, null));
        enrollmentRepository.save(new Enrollment(outsider, other));
    }

    private RequestPostProcessor as(User u) {
        return user(u.getEmail()).authorities(() -> "ROLE_" + u.getRole().name(), () -> "STATUS_ACTIVE");
    }

    private JsonNode json(String url, User who) throws Exception {
        return objectMapper.readTree(mockMvc.perform(get(url).with(as(who))).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
    }

    private long announce(String body, boolean parents, Instant expires) throws Exception {
        String request = objectMapper.writeValueAsString(new AnnouncementDtos.AnnouncementRequest(
                body, true, parents, expires, false, null));
        JsonNode created = objectMapper.readTree(mockMvc.perform(
                        post("/api/admin/classes/" + klass.getId() + "/announcements")
                                .with(as(teacher)).with(csrf()).contentType(MediaType.APPLICATION_JSON).content(request))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());
        return created.get("id").asLong();
    }

    @Test
    void theClassAndItsParentsSeeItOthersDoNotAndReadsCountOnce() throws Exception {
        long id = announce("Joi avem test din $\\frac{a}{b}$.", true, null);

        assertThat(json("/api/student/announcements", ana)).hasSize(1);
        assertThat(json("/api/student/announcements", ana).get(0).get("read").asBoolean()).isFalse();
        assertThat(json("/api/parent/announcements", parent)).hasSize(1);
        assertThat(json("/api/student/announcements", outsider)).isEmpty();
        assertThat(jdbc.queryForObject("select count(*) from notifications where type = 'ANNOUNCEMENT' and user_id in (?, ?)",
                Integer.class, ana.getId(), parent.getId())).isEqualTo(2);

        mockMvc.perform(post("/api/student/announcements/" + id + "/read").with(as(ana)).with(csrf()))
                .andExpect(status().isNoContent());
        mockMvc.perform(post("/api/student/announcements/" + id + "/read").with(as(ana)).with(csrf()))
                .andExpect(status().isNoContent());
        mockMvc.perform(post("/api/student/announcements/" + id + "/read").with(as(outsider)).with(csrf()))
                .andExpect(status().isNotFound());

        JsonNode mine = json("/api/admin/classes/" + klass.getId() + "/announcements", teacher).get(0);
        assertThat(mine.get("readCount").asInt()).isEqualTo(1);
        assertThat(mine.get("audienceCount").asInt()).isEqualTo(2); // Ana + her parent
    }

    @Test
    void notForParentsAndExpiredOnesAreLeftOut() throws Exception {
        announce("Doar pentru elevi.", false, null);
        announce("Ieri.", true, Instant.now().minus(1, ChronoUnit.HOURS));

        assertThat(json("/api/parent/announcements", parent)).isEmpty();
        JsonNode forAna = json("/api/student/announcements", ana);
        assertThat(forAna).hasSize(1);
        assertThat(forAna.get(0).get("body").asString()).isEqualTo("Doar pentru elevi.");
        assertThat(json("/api/admin/classes/" + klass.getId() + "/announcements", teacher)).hasSize(2); // the teacher sees both
    }

    @Test
    void anotherTeachersClassIsNotFoundAndDeletingRemovesIt() throws Exception {
        User stranger = userRepository.save(new User("prof2-" + stamp + "@scoala.ro", "Alt Prof", Role.TEACHER));
        mockMvc.perform(get("/api/admin/classes/" + klass.getId() + "/announcements").with(as(stranger)))
                .andExpect(status().isNotFound());

        long id = announce("De șters", true, null);
        mockMvc.perform(delete("/api/admin/announcements/" + id).with(as(stranger)).with(csrf()))
                .andExpect(status().isNotFound());
        mockMvc.perform(delete("/api/admin/announcements/" + id).with(as(teacher)).with(csrf()))
                .andExpect(status().isNoContent());
        assertThat(json("/api/student/announcements", ana)).isEmpty();
    }

    @Test
    void updatingAnnouncementRefusesOtherTeacherAndChangesTextForOwner() throws Exception {
        User stranger = userRepository.save(new User("prof-put-" + stamp + "@scoala.ro", "Alt Prof", Role.TEACHER));
        long id = announce("Text inițial", true, null);

        String updatedPayload = objectMapper.writeValueAsString(new AnnouncementDtos.AnnouncementRequest(
                "Text actualizat", true, true, null, false, null));

        mockMvc.perform(put("/api/admin/announcements/{id}", id).with(as(stranger)).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(updatedPayload))
                .andExpect(status().isNotFound());

        mockMvc.perform(put("/api/admin/announcements/{id}", id).with(as(teacher)).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(updatedPayload))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.body").value("Text actualizat"));

        assertThat(json("/api/student/announcements", ana).get(0).get("body").asString())
                .isEqualTo("Text actualizat");
    }

    @Test
    void parentMarksReadOnlyForOwnChildAndOtherParentIsRefused() throws Exception {
        User otherParent = userRepository.save(new User("par-alt-" + stamp + "@scoala.ro", "Alt Părinte", Role.PARENT));
        outsider.linkParent(otherParent);
        userRepository.save(outsider);

        long id = announce("Anunț pentru părinți", true, null);

        assertThat(json("/api/parent/announcements", parent).get(0).get("read").asBoolean()).isFalse();
        assertThat(json("/api/student/announcements", ana).get(0).get("read").asBoolean()).isFalse();
        assertThat(json("/api/parent/announcements", otherParent)).isEmpty();

        mockMvc.perform(post("/api/parent/announcements/{id}/read", id).with(as(otherParent)).with(csrf()))
                .andExpect(status().isNotFound());

        mockMvc.perform(post("/api/parent/announcements/{id}/read", id).with(as(parent)).with(csrf()))
                .andExpect(status().isNoContent());

        assertThat(json("/api/parent/announcements", parent).get(0).get("read").asBoolean()).isTrue();
        assertThat(json("/api/student/announcements", ana).get(0).get("read").asBoolean()).isFalse();
    }

    @Test
    void thePreviewIsOneShortLine() {
        assertThat(AnnouncementService.preview("  Joi\n\n test  ")).isEqualTo("Joi test");
        assertThat(AnnouncementService.preview("x".repeat(300))).hasSize(140).endsWith("…");
    }
}
