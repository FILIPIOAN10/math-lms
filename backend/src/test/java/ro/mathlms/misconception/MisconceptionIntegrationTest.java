package ro.mathlms.misconception;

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
import ro.mathlms.quiz.AttemptMode;
import ro.mathlms.quiz.Confidence;
import ro.mathlms.quiz.Quiz;
import ro.mathlms.quiz.QuizAttemptService;
import ro.mathlms.quiz.QuizItem;
import ro.mathlms.quiz.QuizItemRepository;
import ro.mathlms.quiz.QuizItemType;
import ro.mathlms.quiz.QuizOption;
import ro.mathlms.quiz.QuizOptionRepository;
import ro.mathlms.quiz.QuizRepository;
import ro.mathlms.quiz.StudentQuizDtos.StartedAttemptDto;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.UUID;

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
 * Greșeli tipice (V118) over HTTP: the shared catalogue (twins refused, only the author changes an entry), grouping the
 * explanations already written into it, tagging one option, what the student and the parent see (never from a test
 * whose key is still hidden), the class map, and a catch-up homework on one mistake whose right answer fixes it. A
 * practice neither adds a mistake nor fixes one.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(properties = {"app.quiz.expiry-job.initial-delay-ms=3600000", "app.quiz.expiry-job.interval-ms=3600000"})
@AutoConfigureMockMvc
class MisconceptionIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private UserRepository userRepository;
    @Autowired private SchoolClassRepository classRepository;
    @Autowired private EnrollmentRepository enrollmentRepository;
    @Autowired private QuizRepository quizRepository;
    @Autowired private QuizItemRepository itemRepository;
    @Autowired private QuizOptionRepository optionRepository;
    @Autowired private QuizAttemptService attemptService;
    @Autowired private JdbcTemplate jdbc;

    private String stamp;
    private String explanation;
    private User teacher;
    private User otherTeacher;
    private User parent;
    private User otherParent;
    private User ana;
    private User ion;
    private SchoolClass klass;
    private Quiz quiz;
    private QuizItem fractions;
    private QuizOption fractionsRight;
    private QuizOption fractionsTrap;
    private QuizItem moreFractions;
    private QuizOption moreFractionsRight;
    private QuizOption moreFractionsTrap;
    private Quiz retakeQuiz;
    private QuizItem retakeItem;
    private QuizOption retakeTrap;

    @BeforeEach
    void setUp() {
        stamp = String.valueOf(System.nanoTime());
        explanation = "A adunat numărătorii și numitorii (" + stamp + ").";
        teacher = userRepository.save(new User("prof-" + stamp + "@scoala.ro", "Prof Ana", Role.TEACHER));
        otherTeacher = userRepository.save(new User("alt-prof-" + stamp + "@scoala.ro", "Prof Dan", Role.TEACHER));
        parent = userRepository.save(new User("par-" + stamp + "@scoala.ro", "Părinte", Role.PARENT));
        otherParent = userRepository.save(new User("alt-par-" + stamp + "@scoala.ro", "Alt părinte", Role.PARENT));
        User a = new User("ana-" + stamp + "@scoala.ro", "Ana Elev", Role.STUDENT);
        a.linkParent(parent);
        ana = userRepository.save(a);
        ion = userRepository.save(new User("ion-" + stamp + "@scoala.ro", "Ion Elev", Role.STUDENT));
        SchoolClass c = new SchoolClass("8B " + stamp, null);
        c.assignTeacher(teacher.getId());
        klass = classRepository.save(c);
        enrollmentRepository.save(new Enrollment(ana, klass));
        enrollmentRepository.save(new Enrollment(ion, klass));

        quiz = quiz("Fracții " + stamp, 1);
        fractions = itemRepository.save(new QuizItem(quiz, 0, QuizItemType.SINGLE_CHOICE,
                "$\\frac{1}{2}+\\frac{1}{3}$ (" + stamp + ")", 5, null));
        fractionsRight = optionRepository.save(new QuizOption(fractions, 0, "$\\frac{5}{6}$", true));
        fractionsTrap = explained(new QuizOption(fractions, 1, "$\\frac{2}{5}$", false), explanation);
        optionRepository.save(new QuizOption(fractions, 2, "$\\frac{1}{6}$", false));
        moreFractions = itemRepository.save(new QuizItem(quiz, 1, QuizItemType.SINGLE_CHOICE,
                "$\\frac{2}{3}+\\frac{1}{4}$ (" + stamp + ")", 5, null));
        moreFractionsRight = optionRepository.save(new QuizOption(moreFractions, 0, "$\\frac{11}{12}$", true));
        moreFractionsTrap = explained(new QuizOption(moreFractions, 1, "$\\frac{3}{7}$", false),
                "  a adunat numărătorii și   numitorii (" + stamp + ").");

        retakeQuiz = quiz("Cu reluare " + stamp, null); // no limit: it can be written again
        retakeItem = itemRepository.save(new QuizItem(retakeQuiz, 0, QuizItemType.SINGLE_CHOICE,
                "$\\frac{1}{4}+\\frac{1}{4}$ (" + stamp + ")", 5, null));
        optionRepository.save(new QuizOption(retakeItem, 0, "$\\frac{1}{2}$", true));
        retakeTrap = optionRepository.save(new QuizOption(retakeItem, 1, "$\\frac{2}{8}$", false));
    }

    private Quiz quiz(String title, Integer attempts) {
        Quiz q = new Quiz(title, null);
        q.assignToClass(klass);
        q.ownedBy(teacher.getId());
        q.limitAttempts(attempts);
        q.publish();
        return quizRepository.save(q);
    }

    private QuizOption explained(QuizOption option, String text) {
        option.explainMistake(text);
        return optionRepository.save(option);
    }

    private RequestPostProcessor as(User u) {
        return user(u.getEmail()).authorities(() -> "ROLE_" + u.getRole().name(), () -> "STATUS_ACTIVE");
    }

    private JsonNode json(String url, User who) throws Exception {
        return objectMapper.readTree(mockMvc.perform(get(url).with(as(who))).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
    }

    private long create(String name, User who) throws Exception {
        String body = "{\"name\":\"" + name + "\",\"explanation\":\"Aduci întâi la același numitor.\"}";
        return objectMapper.readTree(mockMvc.perform(post("/api/admin/misconceptions").with(as(who)).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString()).get("id").asLong();
    }

    private void tag(QuizOption option, long misconceptionId) throws Exception {
        mockMvc.perform(put("/api/admin/quiz-options/" + option.getId() + "/misconception").with(as(teacher)).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"misconceptionId\":" + misconceptionId + "}"))
                .andExpect(status().isNoContent());
    }

    /** One paper of {@code student} at {@code at}: each choice with how sure they said they were. */
    private void handIn(User student, Quiz at, Object... choicesAndConfidence) {
        StartedAttemptDto attempt = attemptService.startAttempt(at.getId(), student.getEmail());
        for (int i = 0; i < choicesAndConfidence.length; i += 2) {
            QuizOption choice = (QuizOption) choicesAndConfidence[i];
            attemptService.saveResponse(attempt.attemptId(), choice.getItem().getId(), choice.getId(), UUID.randomUUID(),
                    1L, (Confidence) choicesAndConfidence[i + 1], student.getEmail());
        }
        attemptService.submit(attempt.attemptId(), student.getEmail());
    }

    /** A practice of {@code student} at {@code at}: each choice in turn (a later one replaces an earlier), then finished. */
    private void practise(User student, Quiz at, QuizOption... choices) {
        StartedAttemptDto attempt = attemptService.startAttempt(at.getId(), student.getEmail(), AttemptMode.PRACTICE);
        for (QuizOption choice : choices) {
            attemptService.saveResponse(attempt.attemptId(), choice.getItem().getId(), choice.getId(), student.getEmail());
        }
        attemptService.submit(attempt.attemptId(), student.getEmail());
    }

    @Test
    void aPracticeNeitherAddsAMistakeNorFixesOne() throws Exception {
        long id = create("Adună numitorii " + stamp, teacher);
        tag(fractionsTrap, id);
        tag(moreFractionsTrap, id);
        quiz.allowPractice(true);
        quizRepository.save(quiz);
        handIn(ana, quiz, fractionsTrap, Confidence.SURE, moreFractionsRight, Confidence.THINK);

        // A practice shows the right option at once and lets the student switch to it: that proves nothing yet
        practise(ana, quiz, fractionsTrap, fractionsRight);
        assertThat(json("/api/student/misconceptions", ana).get(0).get("rightSince").asBoolean()).isFalse();

        // Nor is a trap left in a practice one more mistake, for the student or in the class map
        practise(ana, quiz, moreFractionsTrap);
        assertThat(json("/api/student/misconceptions", ana).get(0).get("times").asInt()).isEqualTo(1);
        JsonNode map = json("/api/admin/classes/" + klass.getId() + "/misconceptions", teacher);
        assertThat(map.get("misconceptions").get(0).get("times").asInt()).isEqualTo(1);
    }

    @Test
    void theCatalogueRefusesTwinsAndOnlyTheAuthorChangesAnEntry() throws Exception {
        long id = create("Adună numitorii " + stamp, teacher);

        mockMvc.perform(post("/api/admin/misconceptions").with(as(otherTeacher)).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"  adună   NUMITORII " + stamp + "\"}"))
                .andExpect(status().isConflict());
        mockMvc.perform(put("/api/admin/misconceptions/" + id).with(as(otherTeacher)).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"Altceva " + stamp + "\"}"))
                .andExpect(status().isForbidden());
        mockMvc.perform(put("/api/admin/misconceptions/" + id).with(as(teacher)).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"Adună numărătorii " + stamp + "\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Adună numărătorii " + stamp))
                .andExpect(jsonPath("$.explanation").doesNotExist());

        JsonNode seenByOther = find(json("/api/admin/misconceptions", otherTeacher), id);
        assertThat(seenByOther.get("editable").asBoolean()).isFalse(); // shared: read by everyone
        assertThat(find(json("/api/admin/misconceptions", teacher), id).get("editable").asBoolean()).isTrue();
    }

    @Test
    void explanationsAlreadyWrittenAreGroupedAndTaggedAtOnce() throws Exception {
        JsonNode untagged = json("/api/admin/misconceptions/untagged", teacher);
        JsonNode group = null;
        for (JsonNode row : untagged) {
            if (row.get("text").asString().contains(stamp)) {
                group = row;
            }
        }
        assertThat(group).isNotNull();
        assertThat(group.get("options").asInt()).isEqualTo(2); // two wordings of one explanation
        assertThat(json("/api/admin/misconceptions/untagged", otherTeacher).toString()).doesNotContain(stamp);

        long id = create("Adună numărătorii și numitorii " + stamp, teacher);
        mockMvc.perform(post("/api/admin/misconceptions/" + id + "/tag-explanation").with(as(teacher)).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new MisconceptionDtos.TagExplanationRequest(explanation))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.tagged").value(2));

        assertThat(json("/api/admin/quizzes/" + quiz.getId() + "/misconception-tags", teacher)).hasSize(2);
        assertThat(json("/api/admin/misconceptions/untagged", teacher).toString()).doesNotContain(stamp);
        assertThat(find(json("/api/admin/misconceptions", teacher), id).get("options").asInt()).isEqualTo(2);

        mockMvc.perform(delete("/api/admin/misconceptions/" + id).with(as(teacher)).with(csrf()))
                .andExpect(status().isNoContent());
        assertThat(optionRepository.findById(fractionsTrap.getId()).orElseThrow().getMisconceptionId()).isNull();
        assertThat(optionRepository.findById(fractionsTrap.getId()).orElseThrow().getMistake()).isEqualTo(explanation);
    }

    @Test
    void onlyAWrongOptionOfTheTeachersOwnTestIsTagged() throws Exception {
        long id = create("Greșeală " + stamp, teacher);

        mockMvc.perform(put("/api/admin/quiz-options/" + fractionsRight.getId() + "/misconception").with(as(teacher))
                        .with(csrf()).contentType(MediaType.APPLICATION_JSON).content("{\"misconceptionId\":" + id + "}"))
                .andExpect(status().isBadRequest());
        mockMvc.perform(put("/api/admin/quiz-options/" + fractionsTrap.getId() + "/misconception").with(as(otherTeacher))
                        .with(csrf()).contentType(MediaType.APPLICATION_JSON).content("{\"misconceptionId\":" + id + "}"))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/admin/classes/" + klass.getId() + "/misconceptions").with(as(otherTeacher)))
                .andExpect(status().isNotFound());
    }

    @Test
    void theStudentAndTheirParentSeeTheMistakeButNotFromAHiddenKey() throws Exception {
        long id = create("Adună numitorii " + stamp, teacher);
        tag(fractionsTrap, id);
        tag(retakeTrap, id);

        handIn(ana, quiz, fractionsTrap, Confidence.SURE, moreFractionsRight, Confidence.THINK);
        handIn(ana, retakeQuiz, retakeTrap, Confidence.SURE);
        attemptService.startAttempt(retakeQuiz.getId(), ana.getEmail()); // writing it again: this one must not show

        JsonNode mine = json("/api/student/misconceptions", ana);
        assertThat(mine).hasSize(1);
        assertThat(mine.get(0).get("name").asString()).isEqualTo("Adună numitorii " + stamp);
        assertThat(mine.get(0).get("times").asInt()).isEqualTo(1);
        assertThat(mine.get(0).get("sure").asInt()).isEqualTo(1);
        assertThat(mine.get(0).get("rightSince").asBoolean()).isFalse();
        assertThat(json("/api/parent/children/" + ana.getId() + "/misconceptions", parent).get(0).get("times").asInt())
                .isEqualTo(1);
        assertThat(json("/api/admin/students/" + ana.getId() + "/misconceptions", teacher).get(0).get("times").asInt())
                .isEqualTo(2); // the teacher sees every paper

        mockMvc.perform(get("/api/parent/children/" + ana.getId() + "/misconceptions").with(as(otherParent)))
                .andExpect(status().isForbidden());
    }

    @Test
    void theClassMapLeadsToACatchUpHomeworkWhoseRightAnswerFixesTheMistake() throws Exception {
        long id = create("Adună numitorii " + stamp, teacher);
        tag(fractionsTrap, id);
        tag(moreFractionsTrap, id);
        handIn(ana, quiz, fractionsTrap, Confidence.SURE, moreFractionsTrap, null);
        handIn(ion, quiz, fractionsTrap, Confidence.GUESS, moreFractionsRight, null);

        JsonNode map = json("/api/admin/classes/" + klass.getId() + "/misconceptions", teacher);
        assertThat(map.get("classSize").asInt()).isEqualTo(2);
        JsonNode mistake = map.get("misconceptions").get(0);
        assertThat(mistake.get("id").asLong()).isEqualTo(id);
        assertThat(mistake.get("students").asInt()).isEqualTo(2);
        assertThat(mistake.get("times").asInt()).isEqualTo(3);
        assertThat(mistake.get("sure").asInt()).isEqualTo(1);
        assertThat(mistake.get("questions").asInt()).isEqualTo(2);
        assertThat(mistake.get("hits").get(0).get("fullName").asString()).isEqualTo("Ana Elev"); // most times first

        String request = objectMapper.writeValueAsString(new MisconceptionDtos.CatchUpRequest(klass.getId(),
                java.util.List.of(ana.getId()), 1, Instant.now().plus(3, ChronoUnit.DAYS), null));
        JsonNode created = objectMapper.readTree(mockMvc.perform(post("/api/admin/misconceptions/" + id + "/catch-up")
                        .with(as(teacher)).with(csrf()).contentType(MediaType.APPLICATION_JSON).content(request))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());
        assertThat(created.get("questionCount").asInt()).isEqualTo(1);
        long catchUpQuiz = created.get("quizId").asLong();
        Quiz made = quizRepository.findById(catchUpQuiz).orElseThrow();
        assertThat(made.getTitle()).isEqualTo("Recuperare: Adună numitorii " + stamp);
        QuizItem copy = itemRepository.findByQuizIdOrderByPosition(catchUpQuiz).getFirst();
        QuizOption copiedTrap = optionRepository.findByItemIdOrderByPosition(copy.getId()).stream()
                .filter(o -> o.getMisconceptionId() != null).findFirst().orElseThrow();
        assertThat(copiedTrap.getMisconceptionId()).isEqualTo(id); // the copy keeps the tag
        assertThat(jdbc.queryForObject("select count(*) from assignment_students where assignment_id = ?",
                Integer.class, created.get("assignmentId").asLong())).isEqualTo(1);
        assertThat(jdbc.queryForObject("select count(*) from admin_audit_log where action = 'QUIZ_FROM_MISCONCEPTION' and entity_id = ?",
                Integer.class, catchUpQuiz)).isEqualTo(1);

        QuizOption copiedRight = optionRepository.findByItemIdOrderByPosition(copy.getId()).stream()
                .filter(QuizOption::isCorrect).findFirst().orElseThrow();
        handIn(ana, made, copiedRight, Confidence.SURE);

        assertThat(json("/api/student/misconceptions", ana).get(0).get("rightSince").asBoolean()).isTrue();
    }

    @Test
    void aCatchUpWithoutTaggedQuestionsIsRefused() throws Exception {
        long id = create("Fără întrebări " + stamp, teacher);
        String request = objectMapper.writeValueAsString(new MisconceptionDtos.CatchUpRequest(klass.getId(),
                java.util.List.of(ana.getId()), 3, Instant.now().plus(3, ChronoUnit.DAYS), null));

        mockMvc.perform(post("/api/admin/misconceptions/" + id + "/catch-up").with(as(teacher)).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(request))
                .andExpect(status().isConflict());
    }

    private static JsonNode find(JsonNode list, long id) {
        for (JsonNode row : list) {
            if (row.get("id").asLong() == id) {
                return row;
            }
        }
        throw new AssertionError("no entry " + id);
    }
}
