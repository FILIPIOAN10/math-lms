package ro.mathlms.messaging;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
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

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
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
    @Autowired private ConversationRepository conversationRepository;
    @Autowired private MessageRepository messageRepository;
    @Autowired private JdbcTemplate jdbcTemplate;
    @Autowired private ro.mathlms.quiz.QuizRepository quizRepository;
    @Autowired private ro.mathlms.quiz.QuizItemRepository itemRepository;
    @Autowired private ro.mathlms.quiz.QuizAttemptService attemptService;
    @Value("${app.storage.message-images-dir}") private String messageImagesDir;

    private User teacher;
    private User otherTeacher;
    private User ana;
    private User outsider;
    private User otherParent;
    private SchoolClass teachersClass;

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
        teachersClass = classRepository.save(mine);
        enrollmentRepository.save(new Enrollment(ana, teachersClass));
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
    void aPictureAttachedToAMessageIsStoredInTheUploadsFolderAndOpensForBothSides() throws Exception {
        long id = startAsAna();
        MockPart body = new MockPart("body", "Am atașat poza.".getBytes(StandardCharsets.UTF_8));
        body.getHeaders().setContentType(MediaType.TEXT_PLAIN);
        MockMultipartFile picture = new MockMultipartFile("images", "t2.png", MediaType.IMAGE_PNG_VALUE, png());

        JsonNode sent = json(mockMvc.perform(multipart("/api/messages/conversations/" + id + "/messages")
                .file(picture).part(body).with(as(teacher)).with(csrf()))
                .andExpect(status().isCreated()));

        String url = sent.get("images").get(0).asString();
        String name = url.substring(url.lastIndexOf('/') + 1);
        // In the configured folder (inside the uploads volume in prod), not a folder of its own next to the app.
        assertThat(Files.exists(Path.of(messageImagesDir, name))).isTrue();
        assertThat(messageImagesDir).startsWith("uploads/");
        mockMvc.perform(get(url).with(as(ana))).andExpect(status().isOk());
        mockMvc.perform(get(url).with(as(teacher))).andExpect(status().isOk());
        mockMvc.perform(get(url).with(as(outsider))).andExpect(status().isNotFound());
    }

    private static byte[] png() throws Exception {
        BufferedImage image = new BufferedImage(40, 30, BufferedImage.TYPE_INT_RGB);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(image, "png", out);
        return out.toByteArray();
    }

    @Test
    void theTeacherDeletesTheWholeConversationButNobodyElseCan() throws Exception {
        long id = startAsAna();
        send(id, ana, "Nu înțeleg exercițiul 4.").andExpect(status().isCreated());
        send(id, teacher, "Uită-te la exemplul 2.").andExpect(status().isCreated());

        // the student in it, another teacher, an outsider: the same 404, and it stays
        for (User who : List.of(ana, otherTeacher, outsider)) {
            mockMvc.perform(delete("/api/messages/conversations/" + id).with(as(who)).with(csrf()))
                    .andExpect(status().isNotFound());
        }
        assertThat(conversationRepository.findById(id)).isPresent();

        mockMvc.perform(delete("/api/messages/conversations/" + id).with(as(teacher)).with(csrf()))
                .andExpect(status().isNoContent());
        assertThat(conversationRepository.findById(id)).isEmpty();
        assertThat(messageRepository.findAll()).noneMatch(m -> m.getConversationId().equals(id));
        mockMvc.perform(get("/api/messages/conversations/" + id).with(as(ana))).andExpect(status().isNotFound());
        assertThat(json(mockMvc.perform(get("/api/messages/conversations").with(as(teacher))).andExpect(status().isOk()))
                .findValuesAsString("otherName")).doesNotContain("Ana Elev");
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
    void withParentMessagesOffNeitherTheParentNorTheTeacherIsOfferedTheOtherInMesajNou() throws Exception {
        User parent = anasParent();
        setParentMessages(teacher, false);

        assertThat(contactIds(parent)).doesNotContain(teacher.getId());
        assertThat(contactIds(teacher)).contains(ana.getId()).doesNotContain(parent.getId());

        setParentMessages(teacher, true);
        assertThat(contactIds(parent)).contains(teacher.getId());
        assertThat(contactIds(teacher)).contains(ana.getId(), parent.getId());
    }

    @Test
    void aParentIsToldTheTeacherTakesNoParentMessagesNowWhileTheTeacherCanStillAnswer() throws Exception {
        User parent = anasParent();
        String body = "{\"teacherId\":" + teacher.getId() + ",\"studentId\":" + ana.getId() + "}";
        long id = json(mockMvc.perform(post("/api/messages/conversations").with(as(parent)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isCreated())).get("id").asLong();
        send(id, parent, "Are temă de recuperat?").andExpect(status().isCreated());

        setParentMessages(teacher, false);
        String refused = send(id, parent, "Mulțumesc.").andExpect(status().isConflict())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertThat(refused).isEqualTo("Profesorul nu primește acum mesaje de la părinți.");
        send(id, teacher, "Da, fișa 3.").andExpect(status().isCreated());
        mockMvc.perform(get("/api/messages/conversations/" + id + "/messages").with(as(parent))).andExpect(status().isOk());
    }

    @Test
    void theTeacherSwitchesParentMessagesOffInTheSettingsAndParentsCanNeitherStartNorWrite() throws Exception {
        User parent = anasParent();
        String start = "{\"teacherId\":" + teacher.getId() + ",\"studentId\":" + ana.getId() + "}";
        long id = json(mockMvc.perform(post("/api/messages/conversations").with(as(parent)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(start))
                .andExpect(status().isCreated())).get("id").asLong();

        JsonNode before = json(mockMvc.perform(get("/api/me/messaging-settings").with(as(teacher))).andExpect(status().isOk()));
        assertThat(before.get("messagesFromParents").asBoolean()).isTrue();

        JsonNode saved = json(mockMvc.perform(put("/api/me/messaging-settings").with(as(teacher)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"messagesFromParents\":false,\"parentsOfficeHoursOnly\":true,\"officeHoursNote\":\"  Joi 14-15  \"}"))
                .andExpect(status().isOk()));
        assertThat(saved.get("messagesFromParents").asBoolean()).isFalse();
        assertThat(saved.get("parentsOfficeHoursOnly").asBoolean()).isTrue();
        assertThat(saved.get("officeHoursNote").asString()).isEqualTo("Joi 14-15");
        JsonNode after = json(mockMvc.perform(get("/api/me/messaging-settings").with(as(teacher))).andExpect(status().isOk()));
        assertThat(after.get("messagesFromParents").asBoolean()).isFalse();

        mockMvc.perform(post("/api/messages/conversations").with(as(parent)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(start)).andExpect(status().isNotFound());
        send(id, parent, "Mai pot scrie?").andExpect(status().isConflict());
        send(id, ana, "Eu pot.").andExpect(status().isNotFound()); // not Ana's conversation, just checking the parent's
        send(id, teacher, "Răspund eu.").andExpect(status().isCreated());
    }

    @Test
    void theMessagingSettingsBelongToTeachersAndTheNoteIsCapped() throws Exception {
        mockMvc.perform(get("/api/me/messaging-settings").with(as(ana))).andExpect(status().isForbidden());
        mockMvc.perform(put("/api/me/messaging-settings").with(as(otherParent)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"messagesFromParents\":false,\"parentsOfficeHoursOnly\":false,\"officeHoursNote\":null}"))
                .andExpect(status().isForbidden());

        String tooLong = "x".repeat(121);
        mockMvc.perform(put("/api/me/messaging-settings").with(as(teacher)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"messagesFromParents\":false,\"parentsOfficeHoursOnly\":false,\"officeHoursNote\":\"" + tooLong + "\"}"))
                .andExpect(status().isBadRequest());
        assertThat(userRepository.findById(teacher.getId()).orElseThrow().isMessagesFromParents()).isTrue(); // unchanged
    }

    /** 7.5: a second teacher of the class (class_teachers) is a teacher like the first, whatever they may do in it. */
    @ParameterizedTest
    @ValueSource(strings = {"FULL", "GRADE"})
    void theSecondTeacherOfTheClassIsOfferedInMesajNouAndCanBeWrittenTo(String permission) throws Exception {
        User parent = anasParent();
        assertThat(contactIds(ana)).containsExactly(teacher.getId());
        assertThat(contactIds(parent)).containsExactly(teacher.getId());

        jdbcTemplate.update("insert into class_teachers (school_class_id, teacher_id, permission) values (?, ?, ?)",
                teachersClass.getId(), otherTeacher.getId(), permission);

        assertThat(contactIds(ana)).containsExactlyInAnyOrder(teacher.getId(), otherTeacher.getId());
        assertThat(contactIds(parent)).containsExactlyInAnyOrder(teacher.getId(), otherTeacher.getId());
        assertThat(contactIds(otherTeacher)).contains(ana.getId(), parent.getId());

        // What the list offers works: both write to the second teacher, who answers
        for (User who : List.of(ana, parent)) {
            String start = "{\"teacherId\":" + otherTeacher.getId() + ",\"studentId\":" + ana.getId() + "}";
            long id = json(mockMvc.perform(post("/api/messages/conversations").with(as(who)).with(csrf())
                    .contentType(MediaType.APPLICATION_JSON).content(start))
                    .andExpect(status().isCreated())).get("id").asLong();
            send(id, who, "Bună ziua!").andExpect(status().isCreated());
            send(id, otherTeacher, "Bună!").andExpect(status().isCreated());
            mockMvc.perform(get("/api/messages/conversations/" + id).with(as(teacher))).andExpect(status().isNotFound());
        }
    }

    @Test
    void aSecondTeacherWhoTakesNoParentMessagesIsOfferedOnlyToTheStudent() throws Exception {
        User parent = anasParent();
        jdbcTemplate.update("insert into class_teachers (school_class_id, teacher_id) values (?, ?)",
                teachersClass.getId(), otherTeacher.getId());
        setParentMessages(otherTeacher, false);

        assertThat(contactIds(parent)).containsExactly(teacher.getId());
        assertThat(contactIds(ana)).containsExactlyInAnyOrder(teacher.getId(), otherTeacher.getId());
    }

    /** A parent linked to Ana, the student of the teacher's class. */
    private User anasParent() {
        User parent = userRepository.save(new User("par-ana-" + System.nanoTime() + "@scoala.ro", "Părinte Ana", Role.PARENT));
        ana.linkParent(parent);
        ana = userRepository.save(ana);
        return parent;
    }

    private void setParentMessages(User who, boolean on) {
        User fresh = userRepository.findById(who.getId()).orElseThrow();
        fresh.setMessagingPreferences(on, false, null);
        userRepository.save(fresh);
    }

    /** The user ids „Mesaj nou” offers this user. */
    private List<Long> contactIds(User who) throws Exception {
        List<Long> ids = new ArrayList<>();
        json(mockMvc.perform(get("/api/messages/contacts").with(as(who))).andExpect(status().isOk()))
                .forEach(contact -> ids.add(contact.get("id").asLong()));
        return ids;
    }

    @Test
    void aStudentCannotOpenAConversationWithATeacherWhoDoesNotTeachThem() throws Exception {
        String body = "{\"teacherId\":" + teacher.getId() + "}";
        mockMvc.perform(post("/api/messages/conversations").with(as(outsider)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isNotFound());
    }

    @Test
    void aQuestionOnAPaperNobodyWroteInYetDoesNotShowTheStudentTwiceInTheInbox() throws Exception {
        long general = startAsAna();
        send(general, ana, "Bună ziua!").andExpect(status().isCreated());
        ro.mathlms.quiz.Quiz quiz = new ro.mathlms.quiz.Quiz("Teza " + System.nanoTime(), null);
        quiz.ownedBy(teacher.getId());
        quiz.assignToClass(teachersClass);
        quiz.publish();
        quiz = quizRepository.save(quiz);
        ro.mathlms.quiz.QuizItem item = itemRepository.save(
                new ro.mathlms.quiz.QuizItem(quiz, 0, ro.mathlms.quiz.QuizItemType.OPEN, "Explică.", 5, null));
        var attempt = attemptService.startAttempt(quiz.getId(), ana.getEmail(), ro.mathlms.quiz.AttemptMode.TEST);
        attemptService.submit(attempt.attemptId(), ana.getEmail());
        String body = "{\"attemptId\":" + attempt.attemptId() + ",\"itemId\":" + item.getId() + "}";
        long onPaper = json(mockMvc.perform(post("/api/messages/conversations").with(as(ana)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isCreated())).get("id").asLong();

        JsonNode inbox = json(mockMvc.perform(get("/api/messages/conversations").with(as(teacher))).andExpect(status().isOk()));
        assertThat(inbox.findValues("id")).extracting(JsonNode::asLong).contains(general).doesNotContain(onPaper);

        send(onPaper, ana, "De ce am 3 puncte?").andExpect(status().isCreated());
        inbox = json(mockMvc.perform(get("/api/messages/conversations").with(as(teacher))).andExpect(status().isOk()));
        assertThat(inbox.findValues("id")).extracting(JsonNode::asLong).contains(general, onPaper);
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

    @Test
    void theInboxPagesSkipConversationsTheTeacherCannotReadWithNoGapsOrRepeats() throws Exception {
        String stamp = String.valueOf(System.nanoTime());
        Instant base = Instant.now().minusSeconds(3600);
        List<Long> readable = new ArrayList<>();
        Map<Long, Long> expectedUnread = new HashMap<>();
        for (int i = 0; i < 40; i++) {
            User student = userRepository.save(new User("inbox" + i + "-" + stamp + "@scoala.ro", "Elev " + i, Role.STUDENT));
            boolean enrolled = i % 7 != 3; // every seventh one left the class: still in the table, no longer readable
            if (enrolled) enrollmentRepository.save(new Enrollment(student, teachersClass));
            Conversation c = conversationRepository.save(new Conversation(
                    teacher.getId(), student.getId(), student.getId(), null, null, "Tema " + i, base.plusSeconds(i)));
            long unread = i % 3;
            for (int m = 0; m < unread; m++) {
                messageRepository.save(new Message(c.getId(), student.getId(), "Mesaj " + m + " de la " + i, base.plusSeconds(i)));
            }
            if (enrolled) {
                readable.add(0, c.getId()); // newest first
                expectedUnread.put(c.getId(), unread);
            }
        }

        JsonNode first = json(mockMvc.perform(get("/api/messages/conversations?page=0").with(as(teacher))).andExpect(status().isOk()));
        JsonNode second = json(mockMvc.perform(get("/api/messages/conversations?page=1").with(as(teacher))).andExpect(status().isOk()));
        JsonNode third = json(mockMvc.perform(get("/api/messages/conversations?page=2").with(as(teacher))).andExpect(status().isOk()));

        List<Long> seen = new ArrayList<>();
        for (JsonNode page : List.of(first, second)) {
            for (JsonNode c : page) {
                seen.add(c.get("id").asLong());
                assertThat(c.get("unreadCount").asLong()).isEqualTo(expectedUnread.get(c.get("id").asLong()));
            }
        }
        assertThat(first.size()).isEqualTo(30);
        assertThat(seen).containsExactlyElementsOf(readable);
        assertThat(third.size()).isZero();
        // each row shows its own newest message; the menu's number counts only what the teacher can still open
        assertThat(first.get(0).get("preview").asString()).isEmpty(); // no. 39: nobody wrote yet
        assertThat(first.get(3).get("preview").asString()).isEqualTo("Mesaj 1 de la 35"); // of two sent at once
        assertThat(json(mockMvc.perform(get("/api/messages/unread-count").with(as(teacher)))).get("count").asLong())
                .isEqualTo(expectedUnread.values().stream().mapToLong(Long::longValue).sum());

        JsonNode unreadOnly = json(mockMvc.perform(get("/api/messages/conversations?filter=unread").with(as(teacher)))
                .andExpect(status().isOk()));
        assertThat(unreadOnly.findValues("id")).map(JsonNode::asLong)
                .containsExactlyElementsOf(readable.stream().filter(id -> expectedUnread.get(id) > 0).toList());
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

    @Test
    void aSentMessageIsTakenBackWithItsPictureForBothSidesButOnlyByWhoWroteIt() throws Exception {
        long id = startAsAna();
        MockPart body = new MockPart("body", "Am greșit poza.".getBytes(StandardCharsets.UTF_8));
        body.getHeaders().setContentType(MediaType.TEXT_PLAIN);
        JsonNode sent = json(mockMvc.perform(multipart("/api/messages/conversations/" + id + "/messages")
                .file(new MockMultipartFile("images", "t.png", MediaType.IMAGE_PNG_VALUE, png())).part(body)
                .with(as(ana)).with(csrf())).andExpect(status().isCreated()));
        long messageId = sent.get("id").asLong();
        String url = sent.get("images").get(0).asString();
        Path stored = Path.of(messageImagesDir, url.substring(url.lastIndexOf('/') + 1));
        assertThat(Files.exists(stored)).isTrue();

        // the other side of the same conversation cannot take it back
        mockMvc.perform(delete("/api/messages/messages/" + messageId).with(as(teacher)).with(csrf()))
                .andExpect(status().isConflict());
        assertThat(messagesSeenBy(teacher, id)).containsExactly("Am greșit poza.");

        mockMvc.perform(delete("/api/messages/messages/" + messageId).with(as(ana)).with(csrf()))
                .andExpect(status().isNoContent());

        for (User who : List.of(ana, teacher)) {
            JsonNode message = json(mockMvc.perform(get("/api/messages/conversations/" + id + "/messages").with(as(who)))
                    .andExpect(status().isOk())).get(0);
            assertThat(message.get("body").asString()).isEqualTo("Mesaj șters");
            assertThat(message.get("images").size()).isZero();
            assertThat(message.get("deletedAt").isNull()).isFalse();
        }
        assertThat(Files.exists(stored)).isFalse();
        mockMvc.perform(delete("/api/messages/messages/" + messageId).with(as(ana)).with(csrf()))
                .andExpect(status().isConflict()); // once
    }

    @Test
    void afterFiveMinutesAMessageStays() throws Exception {
        long id = startAsAna();
        long messageId = json(send(id, ana, "Rămâne.").andExpect(status().isCreated())).get("id").asLong();
        jdbcTemplate.update("update messages set created_at = created_at - interval '6 minutes' where id = ?", messageId);

        mockMvc.perform(delete("/api/messages/messages/" + messageId).with(as(ana)).with(csrf()))
                .andExpect(status().isConflict());

        assertThat(messagesSeenBy(teacher, id)).containsExactly("Rămâne.");
    }

    @Test
    void onlyTheTeacherMarksAConversationResolvedAndANewMessageOpensItAgain() throws Exception {
        long id = startAsAna();
        send(id, ana, "Nu înțeleg exercițiul 4.").andExpect(status().isCreated());

        mockMvc.perform(post("/api/messages/conversations/" + id + "/resolve").with(as(ana)).with(csrf()))
                .andExpect(status().isNotFound());
        assertThat(resolvedFor(teacher, id)).isFalse();

        mockMvc.perform(post("/api/messages/conversations/" + id + "/resolve").with(as(teacher)).with(csrf()))
                .andExpect(status().isNoContent());
        assertThat(resolvedFor(teacher, id)).isTrue();
        assertThat(resolvedFor(ana, id)).isTrue();

        send(id, ana, "Tot nu înțeleg.").andExpect(status().isCreated());
        assertThat(resolvedFor(teacher, id)).isFalse();
    }

    private List<String> messagesSeenBy(User who, long id) throws Exception {
        return json(mockMvc.perform(get("/api/messages/conversations/" + id + "/messages").with(as(who)))
                .andExpect(status().isOk())).findValuesAsString("body");
    }

    private boolean resolvedFor(User who, long id) throws Exception {
        return json(mockMvc.perform(get("/api/messages/conversations/" + id).with(as(who)))
                .andExpect(status().isOk())).get("resolved").asBoolean();
    }
}
