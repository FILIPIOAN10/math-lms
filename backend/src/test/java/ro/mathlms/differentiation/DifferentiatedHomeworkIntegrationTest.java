package ro.mathlms.differentiation;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.audit.AuditAction;
import ro.mathlms.audit.AuditEntryRepository;
import ro.mathlms.content.ClassArchiveService;
import ro.mathlms.content.Enrollment;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.content.SchoolClass;
import ro.mathlms.content.SchoolClassRepository;
import ro.mathlms.enchapter.EnChapter;
import ro.mathlms.enchapter.EnChapterRepository;
import ro.mathlms.quiz.AttemptMode;
import ro.mathlms.quiz.ItemResponse;
import ro.mathlms.quiz.ItemResponseRepository;
import ro.mathlms.quiz.Quiz;
import ro.mathlms.quiz.QuizAttempt;
import ro.mathlms.quiz.QuizAttemptRepository;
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

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 7.2 on real Postgres over HTTP: the level of each student from their EN mastery on the chosen chapters, one test per
 * student from the questions they have not seen, each given to them alone, and nobody else able to open it.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(properties = {"app.quiz.expiry-job.initial-delay-ms=3600000", "app.quiz.expiry-job.interval-ms=3600000"})
@AutoConfigureMockMvc
class DifferentiatedHomeworkIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private UserRepository userRepository;
    @Autowired private SchoolClassRepository classRepository;
    @Autowired private EnrollmentRepository enrollmentRepository;
    @Autowired private ClassArchiveService classArchive;
    @Autowired private EnChapterRepository chapterRepository;
    @Autowired private QuizRepository quizRepository;
    @Autowired private QuizItemRepository itemRepository;
    @Autowired private QuizOptionRepository optionRepository;
    @Autowired private QuizAttemptRepository attemptRepository;
    @Autowired private ItemResponseRepository responseRepository;
    @Autowired private AuditEntryRepository auditRepository;
    @Autowired private JdbcTemplate jdbc;

    private String stamp;
    private User prof;
    private User bogdan;
    private User ana;   // 6/6 on the chapter: level 3
    private User ion;   // 3/6: level 2
    private User dan;   // nothing answered: level 1
    private SchoolClass schoolClass;
    private EnChapter chapter;
    private Set<String> pastStatements;

    @BeforeEach
    void setUp() {
        stamp = String.valueOf(System.nanoTime());
        prof = active("prof", Role.TEACHER);
        bogdan = active("bogdan", Role.TEACHER);
        ana = active("ana", Role.STUDENT);
        ion = active("ion", Role.STUDENT);
        dan = active("dan", Role.STUDENT);
        schoolClass = new SchoolClass("Clasa d" + stamp, null);
        schoolClass.assignTeacher(prof.getId());
        schoolClass = classRepository.save(schoolClass);
        for (User student : List.of(ana, ion, dan)) {
            enrollmentRepository.save(new Enrollment(student, schoolClass));
        }
        chapter = chapterRepository.findByCode("A2").orElseThrow();

        Quiz past = quiz("Trecut " + stamp);
        List<QuizItem> pastItems = new ArrayList<>();
        for (int i = 0; i < 6; i++) {
            pastItems.add(choice(past, i, "Trecut " + stamp + " întrebarea " + i));
        }
        pastStatements = new HashSet<>(pastItems.stream().map(QuizItem::getStatement).toList());
        answered(past, pastItems, ana, 6);
        answered(past, pastItems, ion, 3);

        Quiz bank = quiz("Banca " + stamp);
        for (int i = 0; i < 12; i++) {
            choice(bank, i, "Banca " + stamp + " întrebarea " + i);
        }
    }

    private User active(String who, Role role) {
        User user = User.registerLocal(who + "." + stamp + "@scoala.ro", "Nume " + who, "HASH", role);
        user.verifyEmail();
        user.approve(role);
        return userRepository.save(user);
    }

    private Quiz quiz(String title) {
        Quiz quiz = new Quiz(title, null);
        quiz.assignToClass(schoolClass);
        quiz.ownedBy(prof.getId());
        return quizRepository.save(quiz);
    }

    private QuizItem choice(Quiz quiz, int position, String statement) {
        QuizItem item = new QuizItem(quiz, position, QuizItemType.SINGLE_CHOICE, statement, 2, null);
        item.pointToEnChapter(chapter);
        item = itemRepository.save(item);
        optionRepository.save(new QuizOption(item, 0, "da", true));
        optionRepository.save(new QuizOption(item, 1, "nu", false));
        return item;
    }

    private void answered(Quiz quiz, List<QuizItem> items, User who, int right) {
        QuizAttempt attempt = new QuizAttempt(quiz, who, Instant.now().minus(2, ChronoUnit.DAYS), AttemptMode.TEST);
        attempt.submit();
        attempt.markGraded(right * 2);
        attempt = attemptRepository.save(attempt);
        for (int i = 0; i < items.size(); i++) {
            ItemResponse response = new ItemResponse(attempt, items.get(i));
            response.gradeAuto(i < right, i < right ? 2 : 0);
            responseRepository.save(response);
        }
    }

    private static RequestPostProcessor as(User account, String role) {
        return user(account.getEmail()).authorities(new SimpleGrantedAuthority("ROLE_" + role),
                new SimpleGrantedAuthority("STATUS_ACTIVE"));
    }

    private ResultActions postJson(String url, Object body, User who, String role) throws Exception {
        return mockMvc.perform(post(url).with(as(who, role)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsString(body)));
    }

    private JsonNode json(ResultActions result) throws Exception {
        return objectMapper.readTree(result.andReturn().getResponse().getContentAsString());
    }

    private Map<String, Object> request(int count, List<Map<String, Object>> overrides) {
        return Map.of("title", "Rapoarte " + stamp, "chapterIds", List.of(chapter.getId()), "count", count,
                "dueAt", Instant.now().plus(3, ChronoUnit.DAYS).toString(), "overrides", overrides);
    }

    private int levelOf(JsonNode preview, User student) {
        for (JsonNode s : preview.get("students")) {
            if (s.get("studentId").asLong() == student.getId()) {
                return s.get("level").asInt();
            }
        }
        throw new AssertionError("no row for " + student.getFullName());
    }

    @Test
    void thePreviewGivesEachStudentTheLevelTheirMasteryEarnsAndATeacherMayMoveOne() throws Exception {
        String url = "/api/admin/classes/" + schoolClass.getId() + "/differentiated/preview";
        JsonNode preview = json(postJson(url, request(4, List.of()), prof, "TEACHER").andExpect(status().isOk()));
        assertThat(levelOf(preview, ana)).isEqualTo(3);
        assertThat(levelOf(preview, ion)).isEqualTo(2);
        assertThat(levelOf(preview, dan)).isEqualTo(1);
        assertThat(preview.get("bank").asInt()).isEqualTo(18);
        assertThat(preview.get("levels").get(0).get("students").asInt()).isEqualTo(1);

        JsonNode moved = json(postJson(url, request(4, List.of(Map.of("studentId", dan.getId(), "level", 2))), prof,
                "TEACHER").andExpect(status().isOk()));
        assertThat(levelOf(moved, dan)).isEqualTo(2);
        assertThat(moved.get("levels").get(1).get("students").asInt()).isEqualTo(2);
    }

    @Test
    void eachStudentGetsTheirOwnUnseenTestThatNoClassmateCanOpen() throws Exception {
        JsonNode created = json(postJson("/api/admin/classes/" + schoolClass.getId() + "/differentiated",
                request(4, List.of(Map.of("studentId", dan.getId(), "level", 2))), prof, "TEACHER")
                .andExpect(status().isCreated()));
        long homeworkId = created.get("id").asLong();
        assertThat(created.get("students").asInt()).isEqualTo(3);

        List<Map<String, Object>> rows = jdbc.queryForList("select q.student_id, q.quiz_id, q.level, q.level_overridden,"
                + " a.catch_up, a.differentiated from assignment_student_quizzes q join assignments a on a.id = q.assignment_id"
                + " where q.homework_id = ?", homeworkId);
        assertThat(rows).hasSize(3);
        Map<Long, Long> quizOf = new java.util.HashMap<>();
        for (Map<String, Object> row : rows) {
            long student = ((Number) row.get("student_id")).longValue();
            long quizId = ((Number) row.get("quiz_id")).longValue();
            quizOf.put(student, quizId);
            assertThat(row.get("catch_up")).isEqualTo(true);
            assertThat(row.get("differentiated")).isEqualTo(true);
            assertThat(row.get("level_overridden")).isEqualTo(student == dan.getId());
            List<QuizItem> items = itemRepository.findByQuizIdOrderByPosition(quizId);
            assertThat(items).hasSize(4);
            if (student != dan.getId()) { // ana and ion answered the past test: never its questions again
                assertThat(items).noneMatch(i -> pastStatements.contains(i.getStatement()));
            }
            assertThat(jdbc.queryForObject("select count(*) from assignment_students s join assignment_student_quizzes q"
                    + " on q.assignment_id = s.assignment_id where q.quiz_id = ?", Integer.class, quizId)).isEqualTo(1);
        }
        assertThat(((Number) rows.stream().filter(r -> ((Number) r.get("student_id")).longValue() == dan.getId())
                .findFirst().orElseThrow().get("level")).intValue()).isEqualTo(2);

        // Ana sees her own test, not Ion's, and opening Ion's is a 404
        JsonNode list = json(mockMvc.perform(get("/api/quiz/quizzes").with(as(ana, "STUDENT"))).andExpect(status().isOk()));
        Set<Long> visible = new HashSet<>();
        list.forEach(q -> visible.add(q.get("id").asLong()));
        assertThat(visible).contains(quizOf.get(ana.getId())).doesNotContain(quizOf.get(ion.getId()), quizOf.get(dan.getId()));
        // ...under the homework's own title: never her name, which only told the teacher's rows apart
        for (long quizId : quizOf.values()) {
            assertThat(quizRepository.findById(quizId).orElseThrow().getTitle()).isEqualTo("Rapoarte " + stamp);
        }
        mockMvc.perform(get("/api/quiz/quizzes/" + quizOf.get(ion.getId())).with(as(ana, "STUDENT")))
                .andExpect(status().isNotFound());
        mockMvc.perform(post("/api/quiz/quizzes/" + quizOf.get(ion.getId()) + "/attempts").with(as(ana, "STUDENT"))
                .with(csrf())).andExpect(status().isNotFound());
        mockMvc.perform(get("/api/quiz/quizzes/" + quizOf.get(ana.getId())).with(as(ana, "STUDENT")))
                .andExpect(status().isOk());

        // the journal says the homework was made and who was moved by hand - by id, never by name, so an erasure reaches it
        var journal = auditRepository.findAll().stream()
                .filter(e -> e.getAction() == AuditAction.HOMEWORK_DIFFERENTIATED)
                .filter(e -> Long.valueOf(homeworkId).equals(e.getEntityId())).toList();
        assertThat(journal).noneMatch(e -> e.getDetails().contains("Nume Dan"));
        assertThat(journal).filteredOn(e -> e.getStudentId() == null).singleElement()
                .satisfies(e -> assertThat(e.getDetails()).endsWith("; mutați de profesor: 1 elev"));
        assertThat(journal).filteredOn(e -> dan.getId().equals(e.getStudentId())).singleElement()
                .satisfies(e -> assertThat(e.getDetails()).isEqualTo("mutat de profesor → nivel 2"));

        // the teacher's list folds the three homeworks into one
        JsonNode homeworks = json(mockMvc.perform(get("/api/admin/differentiated").with(as(prof, "TEACHER")))
                .andExpect(status().isOk()));
        JsonNode mine = null;
        for (JsonNode h : homeworks) {
            if (h.get("id").asLong() == homeworkId) {
                mine = h;
            }
        }
        assertThat(mine).isNotNull();
        assertThat(mine.get("assignmentIds")).hasSize(3);
        Set<Long> folded = new HashSet<>();
        mine.get("quizIds").forEach(id -> folded.add(id.asLong()));
        assertThat(folded).containsExactlyInAnyOrderElementsOf(quizOf.values()); // the Teste list folds them too

        // ...and so does the teacher's calendar: one deadline for the homework, not one per student
        LocalDate today = LocalDate.now(ZoneId.of("Europe/Bucharest"));
        JsonNode events = json(mockMvc.perform(get("/api/calendar/events").param("from", today.toString())
                .param("to", today.plusDays(7).toString()).with(as(prof, "TEACHER"))).andExpect(status().isOk()));
        List<JsonNode> deadlines = new ArrayList<>();
        events.forEach(e -> {
            if (e.get("title").asString().contains("Rapoarte " + stamp)) {
                deadlines.add(e);
            }
        });
        assertThat(deadlines).singleElement().satisfies(e -> {
            assertThat(e.get("title").asString()).isEqualTo("Predare: Rapoarte " + stamp);
            assertThat(e.get("description").asString()).contains("0/3 au predat").contains("diferențiată");
            assertThat(e.get("url").asString()).isEqualTo("/admin/teme-diferentiate/" + homeworkId);
        });
    }

    @Test
    void aSmallBankIsWarnedAboutAndTheSetsAreFilledWithWhatThereIs() throws Exception {
        JsonNode preview = json(postJson("/api/admin/classes/" + schoolClass.getId() + "/differentiated/preview",
                request(15, List.of()), prof, "TEACHER").andExpect(status().isOk()));
        assertThat(preview.get("warnings").toString()).contains("Nivel 3: unii elevi primesc doar 12 întrebări");

        JsonNode created = json(postJson("/api/admin/classes/" + schoolClass.getId() + "/differentiated",
                request(15, List.of()), prof, "TEACHER").andExpect(status().isCreated()));
        Long anaQuiz = jdbc.queryForObject("select quiz_id from assignment_student_quizzes where homework_id = ?"
                + " and student_id = ?", Long.class, created.get("id").asLong(), ana.getId());
        assertThat(itemRepository.findByQuizIdOrderByPosition(anaQuiz)).hasSize(12);
    }

    @Test
    void aStudentWellAboveTheirLevelIsSuggestedTheNextOne() throws Exception {
        JsonNode created = json(postJson("/api/admin/classes/" + schoolClass.getId() + "/differentiated",
                request(4, List.of()), prof, "TEACHER").andExpect(status().isCreated()));
        long homeworkId = created.get("id").asLong();
        Long danQuizId = jdbc.queryForObject("select quiz_id from assignment_student_quizzes where homework_id = ?"
                + " and student_id = ?", Long.class, homeworkId, dan.getId());
        Quiz danQuiz = quizRepository.findById(danQuizId).orElseThrow();
        QuizAttempt attempt = new QuizAttempt(danQuiz, dan, Instant.now(), AttemptMode.TEST);
        attempt.submit();
        attempt.markGraded(8); // 8 of 8
        attemptRepository.save(attempt);

        JsonNode levels = json(mockMvc.perform(get("/api/admin/differentiated/" + homeworkId + "/levels")
                .with(as(prof, "TEACHER"))).andExpect(status().isOk()));
        JsonNode one = levels.get("levels").get(0);
        assertThat(one.get("level").asInt()).isEqualTo(1);
        assertThat(one.get("average").asInt()).isEqualTo(100);
        assertThat(one.get("students").get(0).get("suggestUp").asBoolean()).isTrue();
        assertThat(one.get("students").get(0).get("handedIn").asBoolean()).isTrue();
    }

    @Test
    void theHomeworkOfAnArchivedClassStillFoldsItsTests() throws Exception {
        long id = json(postJson("/api/admin/classes/" + schoolClass.getId() + "/differentiated", request(4, List.of()),
                prof, "TEACHER").andExpect(status().isCreated())).get("id").asLong();
        assertThat(onTheList(id).get("classArchived").asBoolean()).isFalse();

        classArchive.archive(schoolClass.getId());

        assertThat(onTheList(id).get("classArchived").asBoolean()).isTrue();
        assertThat(onTheList(id).get("quizIds")).hasSize(3);
    }

    private JsonNode onTheList(long homeworkId) throws Exception {
        for (JsonNode h : json(mockMvc.perform(get("/api/admin/differentiated").with(as(prof, "TEACHER")))
                .andExpect(status().isOk()))) {
            if (h.get("id").asLong() == homeworkId) {
                return h;
            }
        }
        throw new AssertionError("homework " + homeworkId + " is not on the list");
    }

    @Test
    void anotherTeachersClassIsNotFound() throws Exception {
        postJson("/api/admin/classes/" + schoolClass.getId() + "/differentiated/preview", request(4, List.of()), bogdan,
                "TEACHER").andExpect(status().isNotFound());
        postJson("/api/admin/classes/" + schoolClass.getId() + "/differentiated", request(4, List.of()), bogdan,
                "TEACHER").andExpect(status().isNotFound());
        JsonNode created = json(postJson("/api/admin/classes/" + schoolClass.getId() + "/differentiated",
                request(4, List.of()), prof, "TEACHER").andExpect(status().isCreated()));
        mockMvc.perform(get("/api/admin/differentiated/" + created.get("id").asLong() + "/levels")
                .with(as(bogdan, "TEACHER"))).andExpect(status().isNotFound());
        JsonNode theirs = json(mockMvc.perform(get("/api/admin/differentiated").with(as(bogdan, "TEACHER")))
                .andExpect(status().isOk()));
        theirs.forEach(h -> assertThat(h.get("id").asLong()).isNotEqualTo(created.get("id").asLong()));
        mockMvc.perform(get("/api/admin/differentiated").with(as(ana, "STUDENT"))).andExpect(status().isForbidden());
    }
}
