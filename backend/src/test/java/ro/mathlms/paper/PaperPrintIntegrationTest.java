package ro.mathlms.paper;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.audit.AuditAction;
import ro.mathlms.audit.AuditEntryRepository;
import ro.mathlms.content.Enrollment;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.content.SchoolClass;
import ro.mathlms.content.SchoolClassRepository;
import ro.mathlms.quiz.Quiz;
import ro.mathlms.quiz.QuizAttempt;
import ro.mathlms.quiz.QuizAttemptRepository;
import ro.mathlms.quiz.QuizAttemptStatus;
import ro.mathlms.quiz.QuizItem;
import ro.mathlms.quiz.QuizItemRepository;
import ro.mathlms.quiz.QuizItemType;
import ro.mathlms.quiz.QuizOption;
import ro.mathlms.quiz.QuizOptionRepository;
import ro.mathlms.quiz.QuizRepository;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 7.3 on real Postgres over HTTP: a printing of a test (A/B), the variant for the print page with its own barem, the
 * QR code opening the student's paper attempt (once), the teacher scanning for a student, and every miss a 404.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(properties = {"app.quiz.expiry-job.initial-delay-ms=3600000", "app.quiz.expiry-job.interval-ms=3600000"})
@AutoConfigureMockMvc
class PaperPrintIntegrationTest {

    private static final byte[] PNG = java.util.Base64.getDecoder().decode(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==");

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private UserRepository userRepository;
    @Autowired private SchoolClassRepository classRepository;
    @Autowired private EnrollmentRepository enrollmentRepository;
    @Autowired private QuizRepository quizRepository;
    @Autowired private QuizItemRepository itemRepository;
    @Autowired private QuizOptionRepository optionRepository;
    @Autowired private QuizAttemptRepository attemptRepository;
    @Autowired private AuditEntryRepository auditRepository;
    @Autowired private JdbcTemplate jdbc;

    private String stamp;
    private User prof;
    private User bogdan;
    private User ana;
    private User mihai; // in another class
    private SchoolClass schoolClass;
    private Quiz test;
    private QuizItem open;
    private final List<QuizItem> grile = new ArrayList<>();

    @BeforeEach
    void setUp() {
        stamp = String.valueOf(System.nanoTime());
        prof = active("prof", Role.TEACHER);
        bogdan = active("bogdan", Role.TEACHER);
        ana = active("ana", Role.STUDENT);
        mihai = active("mihai", Role.STUDENT);
        schoolClass = classOf(prof);
        enrollmentRepository.save(new Enrollment(ana, schoolClass));
        enrollmentRepository.save(new Enrollment(mihai, classOf(bogdan)));

        test = new Quiz("Teză " + stamp, null);
        test.assignToClass(schoolClass);
        test.ownedBy(prof.getId());
        test.publish();
        test = quizRepository.save(test);
        for (int i = 0; i < 6; i++) {
            QuizItem item = itemRepository.save(
                    new QuizItem(test, i, QuizItemType.SINGLE_CHOICE, "Calculează $" + i + " + 1$.", 5, null));
            optionRepository.save(new QuizOption(item, 0, "corect " + i, true));
            optionRepository.save(new QuizOption(item, 1, "b", false));
            optionRepository.save(new QuizOption(item, 2, "c", false));
            optionRepository.save(new QuizOption(item, 3, "d", false));
            grile.add(item);
        }
        open = itemRepository.save(new QuizItem(test, 6, QuizItemType.OPEN, "Rezolvă ecuația.", 10, "x = 2"));
    }

    private User active(String who, Role role) {
        User user = User.registerLocal(who + "." + stamp + "@scoala.ro", "Nume " + who, "HASH", role);
        user.verifyEmail();
        user.approve(role);
        return userRepository.save(user);
    }

    private SchoolClass classOf(User teacher) {
        SchoolClass c = new SchoolClass("Clasa " + teacher.getEmail(), null);
        c.assignTeacher(teacher.getId());
        return classRepository.save(c);
    }

    private static RequestPostProcessor as(User account, String role) {
        return user(account.getEmail()).authorities(new SimpleGrantedAuthority("ROLE_" + role),
                new SimpleGrantedAuthority("STATUS_ACTIVE"));
    }

    private JsonNode json(ResultActions result) throws Exception {
        return objectMapper.readTree(result.andReturn().getResponse().getContentAsString());
    }

    private ResultActions print(User who, Long quizId, Long classId, int variants) throws Exception {
        Map<String, Object> body = Map.of("classId", classId, "variants", variants);
        return mockMvc.perform(post("/api/admin/quizzes/" + quizId + "/prints").with(as(who, "TEACHER")).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsString(body)));
    }

    private JsonNode printAB() throws Exception {
        return json(print(prof, test.getId(), schoolClass.getId(), 2).andExpect(status().isCreated()));
    }

    @Test
    void variantsHaveTheirOwnOrderAndBarem() throws Exception {
        long printId = printAB().get("printId").asLong();
        JsonNode a = json(mockMvc.perform(get("/api/admin/prints/" + printId + "/variant/A").with(as(prof, "TEACHER")))
                .andExpect(status().isOk()));
        JsonNode b = json(mockMvc.perform(get("/api/admin/prints/" + printId + "/variant/B").with(as(prof, "TEACHER")))
                .andExpect(status().isOk()));
        JsonNode a2 = json(mockMvc.perform(get("/api/admin/prints/" + printId + "/variant/A").with(as(prof, "TEACHER")))
                .andExpect(status().isOk()));
        assertThat(ids(a)).isEqualTo(ids(a2)).isNotEqualTo(ids(b)).hasSize(7);
        // The barem of every variant names the letter its right option sits under in that variant.
        for (JsonNode variant : List.of(a, b)) {
            for (JsonNode item : variant.get("items")) {
                if (!"SINGLE_CHOICE".equals(item.get("type").asString())) {
                    continue;
                }
                String correct = item.get("correctLetter").asString();
                JsonNode option = item.get("options").get(correct.charAt(0) - 'a');
                assertThat(option.get("text").asString()).startsWith("corect");
                assertThat(option.get("letter").asString()).isEqualTo(correct);
            }
        }
        mockMvc.perform(get("/api/admin/prints/" + printId + "/variant/C").with(as(prof, "TEACHER")))
                .andExpect(status().isNotFound());
    }

    private static List<Long> ids(JsonNode variant) {
        List<Long> ids = new ArrayList<>();
        variant.get("items").forEach(item -> ids.add(item.get("id").asLong()));
        return ids;
    }

    @Test
    void anotherTeacherCannotPrintOrReadThePrinting() throws Exception {
        print(bogdan, test.getId(), schoolClass.getId(), 2).andExpect(status().isNotFound());
        long printId = printAB().get("printId").asLong();
        mockMvc.perform(get("/api/admin/prints/" + printId + "/variant/A").with(as(bogdan, "TEACHER")))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/admin/prints/" + printId).with(as(bogdan, "TEACHER")))
                .andExpect(status().isNotFound());
    }

    @Test
    void theQrCodeOpensOneAttemptAtTheStudentsVariant() throws Exception {
        String token = printAB().get("token").asString();
        JsonNode first = json(mockMvc.perform(get("/api/paper/" + token + "/B").with(as(ana, "STUDENT")))
                .andExpect(status().isOk()));
        JsonNode again = json(mockMvc.perform(get("/api/paper/" + token + "/B").with(as(ana, "STUDENT")))
                .andExpect(status().isOk()));
        assertThat(again.get("attemptId").asLong()).isEqualTo(first.get("attemptId").asLong());
        assertThat(first.get("letter").asString()).isEqualTo("B");
        assertThat(first.get("photoItemId").asLong()).isEqualTo(open.getId());

        QuizAttempt attempt = attemptRepository.findById(first.get("attemptId").asLong()).orElseThrow();
        assertThat(attempt.getPaperVariant()).isEqualTo("B");
        assertThat(attempt.getDeadlineAt()).isNotNull();

        // The page lists the grile in the sheet's order, with the sheet's letters.
        long printId = attempt.getPaperPrint().getId();
        JsonNode b = json(mockMvc.perform(get("/api/admin/prints/" + printId + "/variant/B").with(as(prof, "TEACHER")))
                .andExpect(status().isOk()));
        List<Long> sheet = ids(b);
        List<Long> app = new ArrayList<>();
        first.get("choices").forEach(c -> app.add(c.get("itemId").asLong()));
        assertThat(app).isEqualTo(sheet.stream().filter(id -> !id.equals(open.getId())).toList());

        // Photos go through the usual upload; the student hands it in and it waits for grading.
        mockMvc.perform(multipart("/api/quiz/attempts/" + attempt.getId() + "/responses/" + open.getId() + "/photo")
                        .file(new MockMultipartFile("file", "p1.png", "image/png", PNG)).with(as(ana, "STUDENT")).with(csrf()))
                .andExpect(status().isOk());
        mockMvc.perform(post("/api/quiz/attempts/" + attempt.getId() + "/submit").with(as(ana, "STUDENT")).with(csrf()))
                .andExpect(status().isOk());
        assertThat(attemptRepository.findById(attempt.getId()).orElseThrow().getStatus())
                .isEqualTo(QuizAttemptStatus.SUBMITTED);
        JsonNode grading = json(mockMvc.perform(get("/api/admin/quiz/attempts/" + attempt.getId())
                .with(as(prof, "TEACHER"))).andExpect(status().isOk()));
        assertThat(grading.get("paperVariant").asString()).isEqualTo("B");
    }

    @Test
    void aTestOpenOnASheetIsNotStartedAgainInTheAppButSentBackToTheSheet() throws Exception {
        String token = printAB().get("token").asString();
        long onPaper = json(mockMvc.perform(get("/api/paper/" + token + "/B").with(as(ana, "STUDENT")))
                .andExpect(status().isOk())).get("attemptId").asLong();

        JsonNode openTest = json(mockMvc.perform(get("/api/quiz/quizzes/" + test.getId()).with(as(ana, "STUDENT")))
                .andExpect(status().isOk())).get("openTest");
        assertThat(openTest.get("paperPath").asString()).isEqualTo("/p/" + token + "/B");
        String refusal = startInTheApp().andExpect(status().isBadRequest()).andReturn().getResponse()
                .getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
        assertThat(refusal).contains("Ai început acest test pe foaie");

        // Its time ran out: handed in on the way, so the app says what it says about any paper waiting for its grade.
        jdbc.update("update quiz_attempts set deadline_at = now() - interval '1 day' where id = ?", onPaper);
        startInTheApp().andExpect(status().isBadRequest());
    }

    @Test
    void aTestOpenInTheAppIsNotStartedAgainOnASheet() throws Exception {
        String token = printAB().get("token").asString();
        startInTheApp().andExpect(status().is2xxSuccessful());

        JsonNode openTest = json(mockMvc.perform(get("/api/quiz/quizzes/" + test.getId()).with(as(ana, "STUDENT")))
                .andExpect(status().isOk())).get("openTest");
        assertThat(openTest.get("paperPath").isNull()).isTrue();
        String refusal = mockMvc.perform(get("/api/paper/" + token + "/A").with(as(ana, "STUDENT")))
                .andExpect(status().isBadRequest()).andReturn().getResponse()
                .getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
        assertThat(refusal).contains("deja o lucrare începută");
    }

    private ResultActions startInTheApp() throws Exception {
        return mockMvc.perform(post("/api/quiz/quizzes/" + test.getId() + "/attempts?mode=TEST")
                .with(as(ana, "STUDENT")).with(csrf()));
    }

    @Test
    void aStudentOfAnotherClassGets404() throws Exception {
        String token = printAB().get("token").asString();
        mockMvc.perform(get("/api/paper/" + token + "/A").with(as(mihai, "STUDENT"))).andExpect(status().isNotFound());
        mockMvc.perform(get("/api/paper/" + token + "/C").with(as(ana, "STUDENT"))).andExpect(status().isNotFound());
        mockMvc.perform(get("/api/paper/nope" + stamp + "/A").with(as(ana, "STUDENT"))).andExpect(status().isNotFound());
    }

    @Test
    void theTeacherScansForAStudentAndTheJournalSaysSo() throws Exception {
        long printId = printAB().get("printId").asLong();
        Map<String, Object> body = Map.of("studentId", ana.getId(), "letter", "A");
        JsonNode scan = json(mockMvc.perform(post("/api/admin/prints/" + printId + "/scan").with(as(prof, "TEACHER"))
                        .with(csrf()).contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isOk()));
        long attemptId = scan.get("attemptId").asLong();
        mockMvc.perform(multipart("/api/admin/prints/attempts/" + attemptId + "/photo")
                        .file(new MockMultipartFile("file", "p1.png", "image/png", PNG)).with(as(prof, "TEACHER")).with(csrf()))
                .andExpect(status().isOk());
        mockMvc.perform(post("/api/admin/prints/attempts/" + attemptId + "/submit").with(as(prof, "TEACHER")).with(csrf()))
                .andExpect(status().isOk());
        assertThat(attemptRepository.findById(attemptId).orElseThrow().getStatus()).isEqualTo(QuizAttemptStatus.SUBMITTED);
        assertThat(auditRepository.findAll()).anyMatch(e -> e.getAction() == AuditAction.PAPER_SCANNED
                && Long.valueOf(attemptId).equals(e.getEntityId()));

        JsonNode roster = json(mockMvc.perform(get("/api/admin/prints/" + printId).with(as(prof, "TEACHER")))
                .andExpect(status().isOk()));
        assertThat(roster.get("students")).anyMatch(s -> s.get("studentId").asLong() == ana.getId()
                && "SUBMITTED".equals(s.get("status").asString()));

        // A student outside the printing's class cannot be scanned in, nor by another teacher.
        Map<String, Object> stranger = Map.of("studentId", mihai.getId(), "letter", "A");
        mockMvc.perform(post("/api/admin/prints/" + printId + "/scan").with(as(prof, "TEACHER")).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsString(stranger)))
                .andExpect(status().isNotFound());
        mockMvc.perform(post("/api/admin/prints/" + printId + "/scan").with(as(bogdan, "TEACHER")).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isNotFound());
        mockMvc.perform(put("/api/admin/prints/attempts/" + attemptId + "/responses/" + grile.getFirst().getId())
                        .with(as(bogdan, "TEACHER")).with(csrf()).contentType(MediaType.APPLICATION_JSON).content("{\"optionId\":1}"))
                .andExpect(status().isNotFound());
    }

    @Test
    void aColleagueOfTheSameSchoolReadsASharedTestButNotItsRosterOrPapers() throws Exception {
        long school = jdbc.queryForObject("insert into schools (name) values (?) returning id", Long.class,
                "Școala " + stamp);
        jdbc.update("update users set school_id = ? where id in (?, ?)", school, prof.getId(), bogdan.getId());
        jdbc.update("update quizzes set shared_with_school = true where id = ?", test.getId());
        long printId = printAB().get("printId").asLong();
        Map<String, Object> body = Map.of("studentId", ana.getId(), "letter", "A");
        long attemptId = json(mockMvc.perform(post("/api/admin/prints/" + printId + "/scan").with(as(prof, "TEACHER"))
                        .with(csrf()).contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isOk())).get("attemptId").asLong();

        // the shared test itself is readable by the colleague...
        mockMvc.perform(get("/api/admin/quizzes/" + test.getId()).with(as(bogdan, "TEACHER")))
                .andExpect(status().isOk());
        // ...the scanned paper and the class roster are not
        mockMvc.perform(get("/api/admin/prints/attempts/" + attemptId).with(as(bogdan, "TEACHER")))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/admin/prints/" + printId).with(as(bogdan, "TEACHER")))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/admin/prints/attempts/" + attemptId).with(as(prof, "TEACHER")))
                .andExpect(status().isOk());
    }
}
