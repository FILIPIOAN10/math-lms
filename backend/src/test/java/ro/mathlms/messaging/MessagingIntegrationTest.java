package ro.mathlms.messaging;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockPart;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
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

import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The messaging endpoints over HTTP, on real Postgres: above all, that nobody outside a conversation can read it,
 * write in it or act on it - another student, another teacher, a parent of another child - and that each gets the
 * same 404 as for a conversation that does not exist (no hint that it does).
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class MessagingIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private UserRepository userRepository;
    @Autowired private SchoolClassRepository classRepository;
    @Autowired private EnrollmentRepository enrollmentRepository;

    private User teacher;
    private User otherTeacher;
    private User ana;
    private User outsider;
    private User otherParent;

    @BeforeEach
    void setUp() {
        String stamp = String.valueOf(System.nanoTime());
        teacher = userRepository.save(new User("prof-" + stamp + "@scoala.ro", "Prof Ana", Role.TEACHER));
        otherTeacher = userRepository.save(new User("prof2-" + stamp + "@scoala.ro", "Prof Dan", Role.TEACHER));
        ana = userRepository.save(new User("ana-" + stamp + "@scoala.ro", "Ana Elev", Role.STUDENT));
        otherParent = userRepository.save(new User("par-" + stamp + "@scoala.ro", "Părinte Alt", Role.PARENT));
        User outsiderStudent = new User("alt-" + stamp + "@scoala.ro", "Alt Elev", Role.STUDENT);
        outsiderStudent.linkParent(otherParent);
        outsider = userRepository.save(outsiderStudent);

        SchoolClass mine = new SchoolClass("8B " + stamp, null);
        mine.assignTeacher(teacher.getId());
        enrollmentRepository.save(new Enrollment(ana, classRepository.save(mine)));
        SchoolClass other = new SchoolClass("8C " + stamp, null);
        other.assignTeacher(otherTeacher.getId());
        enrollmentRepository.save(new Enrollment(outsider, classRepository.save(other)));
    }

    private RequestPostProcessor as(User u) {
        return user(u.getEmail()).authorities(() -> "ROLE_" + u.getRole().name(), () -> "STATUS_ACTIVE");
    }

    private JsonNode json(ResultActions result) throws Exception {
        return objectMapper.readTree(result.andReturn().getResponse().getContentAsString());
    }

    private long startAsAna() throws Exception {
        String body = "{\"teacherId\":" + teacher.getId() + ",\"subject\":\"Tema 3\"}";
        return json(mockMvc.perform(post("/api/messages/conversations").with(as(ana)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isCreated())).get("id").asLong();
    }

    private ResultActions send(long conversationId, User who, String text) throws Exception {
        MockPart part = new MockPart("body", text.getBytes(StandardCharsets.UTF_8));
        part.getHeaders().setContentType(MediaType.TEXT_PLAIN);
        return mockMvc.perform(multipart("/api/messages/conversations/" + conversationId + "/messages")
                .part(part).with(as(who)).with(csrf()));
    }

    @Test
    void theTwoParticipantsReadAndWriteTheirConversation() throws Exception {
        long id = startAsAna();
        send(id, ana, "Nu înțeleg exercițiul 4.").andExpect(status().isCreated());
        send(id, teacher, "Uită-te la exemplul 2.").andExpect(status().isCreated());

        JsonNode thread = json(mockMvc.perform(get("/api/messages/conversations/" + id + "/messages").with(as(ana)))
                .andExpect(status().isOk()));
        assertThat(thread.findValuesAsString("body")).contains("Nu înțeleg exercițiul 4.", "Uită-te la exemplul 2.");
        mockMvc.perform(get("/api/messages/conversations/" + id).with(as(teacher))).andExpect(status().isOk());
    }

    @Test
    void anotherStudentCannotReadWriteOrActOnTheConversation() throws Exception {
        long id = startAsAna();
        long messageId = json(send(id, ana, "Doar pentru profesoară.").andExpect(status().isCreated())).get("id").asLong();

        assertAllClosedTo(outsider, id, messageId);
        JsonNode list = json(mockMvc.perform(get("/api/messages/conversations").with(as(outsider))).andExpect(status().isOk()));
        assertThat(list.findValues("id")).noneMatch(node -> node.asLong() == id);
    }

    @Test
    void aTeacherWhoIsNotInTheConversationCannotReadIt() throws Exception {
        long id = startAsAna();
        long messageId = json(send(id, ana, "Doar pentru profesoară.").andExpect(status().isCreated())).get("id").asLong();

        assertAllClosedTo(otherTeacher, id, messageId);
    }

    @Test
    void aParentOfAnotherChildCannotReadIt() throws Exception {
        long id = startAsAna();
        long messageId = json(send(id, ana, "Doar pentru profesoară.").andExpect(status().isCreated())).get("id").asLong();

        assertAllClosedTo(otherParent, id, messageId);
    }

    @Test
    void aStudentCannotOpenAConversationWithATeacherWhoDoesNotTeachThem() throws Exception {
        String body = "{\"teacherId\":" + teacher.getId() + "}";
        mockMvc.perform(post("/api/messages/conversations").with(as(outsider)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isNotFound());
    }

    @Test
    void theUnreadCountFollowsReadingTheConversation() throws Exception {
        long id = startAsAna();
        send(id, teacher, "Ai o notă nouă.").andExpect(status().isCreated());

        assertThat(json(mockMvc.perform(get("/api/messages/unread-count").with(as(ana)))).get("count").asLong()).isEqualTo(1);
        mockMvc.perform(post("/api/messages/conversations/" + id + "/read").with(as(ana)).with(csrf()))
                .andExpect(status().isNoContent());
        assertThat(json(mockMvc.perform(get("/api/messages/unread-count").with(as(ana)))).get("count").asLong()).isZero();
    }

    /** Every way into the conversation answers 404 for `who`, and nothing they try changes it. */
    private void assertAllClosedTo(User who, long id, long messageId) throws Exception {
        String base = "/api/messages/conversations/" + id;
        mockMvc.perform(get(base).with(as(who))).andExpect(status().isNotFound());
        mockMvc.perform(get(base + "/messages").with(as(who))).andExpect(status().isNotFound());
        send(id, who, "Intru și eu.").andExpect(status().isNotFound());
        mockMvc.perform(post(base + "/read").with(as(who)).with(csrf())).andExpect(status().isNotFound());
        mockMvc.perform(post(base + "/resolve").with(as(who)).with(csrf())).andExpect(status().isNotFound());
        mockMvc.perform(delete("/api/messages/messages/" + messageId).with(as(who)).with(csrf())).andExpect(status().isNotFound());
        mockMvc.perform(get("/api/messages/images/" + id + "/x.jpg").with(as(who))).andExpect(status().isNotFound());

        JsonNode thread = json(mockMvc.perform(get(base + "/messages").with(as(ana))).andExpect(status().isOk()));
        assertThat(thread.findValuesAsString("body")).doesNotContain("Intru și eu.");
        assertThat(thread.findValues("deletedAt")).allMatch(JsonNode::isNull);
    }
}
