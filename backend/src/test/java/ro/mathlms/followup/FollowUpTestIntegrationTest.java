package ro.mathlms.followup;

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
import org.springframework.transaction.support.TransactionTemplate;
import ro.mathlms.notification.NotificationRepository;
import ro.mathlms.notification.NotificationType;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.assignment.Assignment;
import ro.mathlms.assignment.AssignmentRepository;
import ro.mathlms.audit.AuditAction;
import ro.mathlms.audit.AuditEntryRepository;
import ro.mathlms.content.ClassArchiveService;
import ro.mathlms.content.Enrollment;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.content.SchoolClass;
import ro.mathlms.content.SchoolClassRepository;
import ro.mathlms.enchapter.EnArea;
import ro.mathlms.enchapter.EnChapter;
import ro.mathlms.enchapter.EnChapterRepository;
import ro.mathlms.quiz.ItemResponse;
import ro.mathlms.quiz.ItemResponseRepository;
import ro.mathlms.quiz.Quiz;
import ro.mathlms.quiz.QuizAttempt;
import ro.mathlms.quiz.QuizAttemptRepository;
import ro.mathlms.quiz.QuizItem;
import ro.mathlms.quiz.QuizItemPart;
import ro.mathlms.quiz.QuizItemPartRepository;
import ro.mathlms.quiz.QuizItemRepository;
import ro.mathlms.quiz.QuizItemType;
import ro.mathlms.quiz.QuizOption;
import ro.mathlms.quiz.QuizOptionRepository;
import ro.mathlms.quiz.QuizRepository;
import ro.mathlms.quiz.QuizStatus;
import ro.mathlms.recap.RecapExercise;
import ro.mathlms.recap.RecapExerciseRepository;
import ro.mathlms.recap.RecapPart;
import ro.mathlms.recap.RecapReview;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.StringJoiner;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * „Test asemănător” on real Postgres, over HTTP: from a graded paper, for each question the student lost points on, the
 * teacher's unseen questions and the collection's approved exercises on the same EN chapter (nearest by meaning among
 * them, when indexed), a default pick that never repeats; then a published test of the picks, homework for that student
 * only, each question remembering the one it stands in for.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(properties = {"app.quiz.expiry-job.initial-delay-ms=3600000", "app.quiz.expiry-job.interval-ms=3600000"})
@AutoConfigureMockMvc
class FollowUpTestIntegrationTest {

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
    @Autowired private QuizItemPartRepository partRepository;
    @Autowired private QuizAttemptRepository attemptRepository;
    @Autowired private ItemResponseRepository responseRepository;
    @Autowired private RecapExerciseRepository recapRepository;
    @Autowired private AssignmentRepository assignmentRepository;
    @Autowired private AuditEntryRepository auditRepository;
    @Autowired private TransactionTemplate tx;
    @Autowired private NotificationRepository notificationRepository;
    @Autowired private JdbcTemplate jdbc;

    private String stamp;
    private User prof;
    private User bogdan;
    private User ana;
    private SchoolClass schoolClass;
    private EnChapter chX;
    private EnChapter chY;
    private EnChapter chZ;
    private int axis;

    // The paper: q1 and q2 lost (X), q3 lost on its requirement a) (Y; b) on Z was right), q4 right.
    private Quiz testul1;
    private QuizItem q1;
    private QuizItem q2;
    private QuizItem q3;
    private QuizItem q4;
    private QuizAttempt paper;

    // The bank, the collection.
    private QuizItem b1;
    private QuizItem b2;
    private QuizItem b3;
    private QuizItem b4;
    private QuizItem seenCopy;
    private QuizItem seen;
    private QuizItem notMine;
    private RecapExercise rX;
    private RecapExercise rY;
    private RecapExercise rDraft;
    private RecapExercise rNoFigure;

    @BeforeEach
    void setUp() {
        stamp = String.valueOf(System.nanoTime());
        prof = active("prof", Role.TEACHER);
        bogdan = active("bogdan", Role.TEACHER);
        ana = active("ana", Role.STUDENT);
        schoolClass = new SchoolClass("Clasa " + stamp, null);
        schoolClass.assignTeacher(prof.getId());
        schoolClass = classRepository.save(schoolClass);
        enrollmentRepository.save(new Enrollment(ana, schoolClass));
        chX = chapter("Ordinea operațiilor");
        chY = chapter("Arii");
        chZ = chapter("Volume");
        axis = (int) (Math.abs(System.nanoTime() / 100) % 300) * 5;

        testul1 = quiz("Testul 1 " + stamp, schoolClass, prof, true);
        q1 = grila(testul1, 0, "Calculează $2 + 3 \\cdot 4$.", chX, true);
        q2 = grila(testul1, 1, "Calculează $10 - 2 \\cdot 3$.", chX, true);
        q3 = itemRepository.save(new QuizItem(testul1, 2, QuizItemType.OPEN, "Un pătrat și un cub.", 10, null));
        QuizItemPart partA = new QuizItemPart(q3, 0, "Aria pătratului cu latura 3.", 5, "9");
        partA.pointToEnChapter(chY);
        QuizItemPart partB = new QuizItemPart(q3, 1, "Volumul cubului cu latura 2.", 5, "8");
        partB.pointToEnChapter(chZ);
        partRepository.save(partA);
        partRepository.save(partB);
        q4 = grila(testul1, 3, "Calculează $1 + 1 \\cdot 1$.", chX, true);
        paper = graded(testul1, Map.of(q1, 0, q3, 5, q4, 5), Map.of(partA.getId(), 0, partB.getId(), 5));

        Quiz banca = quiz("Banca " + stamp, null, prof, false);
        b1 = grila(banca, 0, "Calculează $7 + 2 \\cdot 5$.", chX, true);
        b2 = grila(banca, 1, "Calculează $9 - 3 \\cdot 2$.", chX, false); // no right option yet: not usable
        b3 = itemRepository.save(new QuizItem(banca, 2, QuizItemType.OPEN, "Aria dreptunghiului 3 pe 4.", 10, "12"));
        b3.pointToEnChapter(chY);
        b3 = itemRepository.save(b3);
        b4 = grila(banca, 3, "Calculează $6 + 4 \\cdot 2$.", chZ, true); // another chapter, but near q1 by meaning
        seenCopy = grila(banca, 4, "Calculează  $1 + 1 \\cdot 1$. ", chX, true); // q4 again: the student knows it

        Quiz vechi = quiz("Vechi " + stamp, schoolClass, prof, true);
        seen = grila(vechi, 0, "Calculează $3 + 3 \\cdot 3$.", chX, true);
        QuizAttempt old = new QuizAttempt(vechi, ana);
        old.submit();
        attemptRepository.save(old);

        Quiz other = quiz("Al lui Bogdan " + stamp, null, bogdan, true);
        notMine = grila(other, 0, "Calculează $4 + 4 \\cdot 4$.", chX, true);

        rX = recap(1, "Calculează $(2 + 3) \\cdot 4$ și $2 + 3 \\cdot 4$.", chX, RecapReview.APPROVED, false);
        rY = recap(2, "Un teren pătrat are latura de 20 m.", chY, RecapReview.APPROVED, false);
        rDraft = recap(3, "Aria triunghiului dreptunghic.", chY, RecapReview.DRAFT, false);
        rNoFigure = recap(4, "Aria trapezului din figură.", chY, RecapReview.APPROVED, true);

        index(q1, vector(0, 0));
        index(b4, vector(1, 0.3)); // 0.042: near
        index(b1, far());          // 1.0: not near by meaning, still on the same chapter
    }

    // --- fixtures ---

    private User active(String who, Role role) {
        User user = User.registerLocal(who + "." + stamp + "@scoala.ro", "Nume " + who, "HASH", role);
        user.verifyEmail();
        user.approve(role);
        return userRepository.save(user);
    }

    private EnChapter chapter(String title) {
        String base36 = "0000000" + Long.toString(System.nanoTime() / 100, 36).toUpperCase();
        return chapterRepository.save(new EnChapter("F" + base36.substring(base36.length() - 7), title,
                EnArea.ALGEBRA, 980, null));
    }

    private Quiz quiz(String title, SchoolClass forClass, User owner, boolean published) {
        Quiz quiz = new Quiz(title, null);
        quiz.assignToClass(forClass);
        quiz.ownedBy(owner.getId());
        if (published) {
            quiz.publish();
        }
        return quizRepository.save(quiz);
    }

    private QuizItem grila(Quiz quiz, int position, String statement, EnChapter chapter, boolean answered) {
        QuizItem item = new QuizItem(quiz, position, QuizItemType.SINGLE_CHOICE, statement, 5, null);
        item.pointToEnChapter(chapter);
        item = itemRepository.save(item);
        optionRepository.save(new QuizOption(item, 0, "14", answered));
        optionRepository.save(new QuizOption(item, 1, "20", false));
        return item;
    }

    /** Ana's paper, handed in and final: points per question answered (others left blank), per requirement of q3. */
    private QuizAttempt graded(Quiz quiz, Map<QuizItem, Integer> points, Map<Long, Integer> partPoints) {
        QuizAttempt attempt = new QuizAttempt(quiz, ana);
        attempt.submit();
        QuizAttempt saved = attemptRepository.save(attempt);
        int score = 0;
        for (Map.Entry<QuizItem, Integer> entry : points.entrySet()) {
            QuizItem item = entry.getKey();
            ItemResponse response = new ItemResponse(saved, item);
            if (item.getType() == QuizItemType.OPEN) {
                response.gradeParts(partRepository.findByItemIdOrderByPosition(item.getId()), partPoints, null);
            } else {
                response.gradeAuto(entry.getValue() == item.getPoints(), entry.getValue());
            }
            responseRepository.save(response);
            score += entry.getValue();
        }
        saved.markGraded(score);
        return attemptRepository.save(saved);
    }

    private RecapExercise recap(int number, String statement, EnChapter chapter, RecapReview review, boolean figureMissing) {
        RecapExercise exercise = new RecapExercise("F" + stamp + "-" + number, 7, number, "AGREE");
        exercise.write(statement, "Pașii.", "Răspunsul", null,
                List.of(new RecapPart("Aflați aria.", "20 · 20 = 400", "400 m²", "400", true)));
        exercise.pointToEnChapter(chapter);
        exercise.markFigureMissing(figureMissing);
        if (review != RecapReview.DRAFT) {
            exercise.review(review, prof.getId(), Instant.now());
        }
        return recapRepository.save(exercise);
    }

    private String vector(int k, double tilt) {
        StringJoiner joiner = new StringJoiner(",", "[", "]");
        for (int i = 0; i < 1536; i++) {
            joiner.add(i == axis ? "1" : (k > 0 && i == axis + k) ? String.valueOf(tilt) : "0");
        }
        return joiner.toString();
    }

    private String far() {
        StringJoiner joiner = new StringJoiner(",", "[", "]");
        for (int i = 0; i < 1536; i++) {
            joiner.add(i == axis + 4 ? "1" : "0");
        }
        return joiner.toString();
    }

    private void index(QuizItem item, String vector) {
        jdbc.update("INSERT INTO similar_index (item_id, content_hash, embedded_with, embedding) VALUES (?, ?, 'm', ?::vector)",
                item.getId(), "h".repeat(64), vector);
    }

    private static RequestPostProcessor as(User account, String role) {
        return user(account.getEmail()).authorities(new SimpleGrantedAuthority("ROLE_" + role),
                new SimpleGrantedAuthority("STATUS_ACTIVE"));
    }

    private RequestPostProcessor asProf() {
        return as(prof, "TEACHER");
    }

    private String url(QuizAttempt attempt) {
        return "/api/admin/quiz/attempts/" + attempt.getId() + "/follow-up";
    }

    private JsonNode json(ResultActions result) throws Exception {
        return objectMapper.readTree(result.andReturn().getResponse().getContentAsString());
    }

    private static Map<String, Object> pick(QuizItem lost, String kind, Long id) {
        return Map.of("itemId", lost.getId(), "kind", kind, "id", id);
    }

    private ResultActions create(RequestPostProcessor who, QuizAttempt attempt, List<Map<String, Object>> picks)
            throws Exception {
        Map<String, Object> body = Map.of("title", "Testul 1 — asemănător", "picks", picks,
                "dueAt", Instant.now().plus(7, ChronoUnit.DAYS).toString());
        return mockMvc.perform(post(url(attempt)).with(who).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsString(body)));
    }

    private static List<String> candidates(JsonNode question) {
        List<String> keys = new ArrayList<>();
        question.get("candidates").forEach(c -> keys.add(c.get("kind").asString() + ":" + c.get("id").asLong()));
        return keys;
    }

    // --- the proposal ---

    @Test
    void proposesForEachLostQuestionTheUnseenQuestionsAndExercisesOfItsChapter() throws Exception {
        JsonNode body = json(mockMvc.perform(get(url(paper)).with(asProf())).andExpect(status().isOk()));

        assertThat(body.get("quizTitle").asString()).isEqualTo(testul1.getTitle());
        assertThat(body.get("studentName").asString()).isEqualTo("Nume Ana");
        assertThat(body.get("suggestedTitle").asString()).isEqualTo(testul1.getTitle() + " — test asemănător");
        JsonNode questions = body.get("questions");
        assertThat(questions).hasSize(3); // q4 was right
        JsonNode first = questions.get(0);
        assertThat(first.get("itemId").asLong()).isEqualTo(q1.getId());
        assertThat(first.get("number").asString()).isEqualTo("1");
        assertThat(first.get("points").asInt()).isEqualTo(5);
        assertThat(first.get("awardedPoints").asInt()).isZero();
        assertThat(first.get("enChapter").get("code").asString()).isEqualTo(chX.getCode());
        // Same chapter first (a grilă before an exercise), then near by meaning in another chapter. Never b2 (no
        // right option), a question the student saw (in a paper, or as a copy of one), nor another teacher's.
        assertThat(candidates(first)).containsExactly("QUESTION:" + b1.getId(), "RECAP:" + rX.getId(),
                "QUESTION:" + b4.getId());
        JsonNode shown = first.get("candidates").get(0);
        assertThat(shown.get("type").asString()).isEqualTo("SINGLE_CHOICE");
        assertThat(shown.get("statement").asString()).isEqualTo("Calculează $7 + 2 \\cdot 5$.");
        assertThat(shown.get("origin").asString()).isEqualTo("Banca " + stamp);
        JsonNode exercise = first.get("candidates").get(1);
        assertThat(exercise.get("type").asString()).isEqualTo("OPEN");
        assertThat(exercise.get("origin").asString()).isEqualTo("F" + stamp + "-1");
        assertThat(exercise.get("parts").get(0).asString()).isEqualTo("Aflați aria.");
        assertThat(first.get("suggestedIndex").asInt()).isZero();

        JsonNode second = questions.get(1); // left blank: lost too
        assertThat(second.get("itemId").asLong()).isEqualTo(q2.getId());
        assertThat(second.get("awardedPoints").asInt()).isZero();
        assertThat(candidates(second)).containsExactly("QUESTION:" + b1.getId(), "RECAP:" + rX.getId());
        assertThat(second.get("suggestedIndex").asInt()).isEqualTo(1); // b1 already went to question 1

        JsonNode third = questions.get(2); // lost on a) only: the chapter of a), not of b)
        assertThat(third.get("itemId").asLong()).isEqualTo(q3.getId());
        assertThat(third.get("awardedPoints").asInt()).isEqualTo(5);
        assertThat(third.get("enChapter").get("code").asString()).isEqualTo(chY.getCode());
        assertThat(candidates(third)).containsExactly("QUESTION:" + b3.getId(), "RECAP:" + rY.getId());
        assertThat(third.get("suggestedIndex").asInt()).isZero();
        List<String> all = new ArrayList<>();
        questions.forEach(q -> all.addAll(candidates(q)));
        assertThat(all).doesNotContain("QUESTION:" + seen.getId(), "QUESTION:" + seenCopy.getId(),
                "QUESTION:" + notMine.getId(), "QUESTION:" + b2.getId(), "RECAP:" + rDraft.getId(),
                "RECAP:" + rNoFigure.getId());
    }

    @Test
    void aPaperWithEverythingRightHasNothingToFollowUp() throws Exception {
        Quiz easy = quiz("Ușor " + stamp, schoolClass, prof, true);
        QuizItem only = grila(easy, 0, "Calculează $5 \\cdot 5$.", chX, true);
        QuizAttempt perfect = graded(easy, Map.of(only, 5), Map.of());

        JsonNode body = json(mockMvc.perform(get(url(perfect)).with(asProf())).andExpect(status().isOk()));

        assertThat(body.get("questions")).isEmpty();
    }

    // --- the new test ---

    @Test
    void createsAPublishedTestForThatStudentOnlyEachQuestionPairedWithTheOneItStandsIn() throws Exception {
        JsonNode created = json(create(asProf(), paper, List.of(
                pick(q3, "RECAP", rY.getId()), pick(q1, "QUESTION", b1.getId())))
                .andExpect(status().isCreated()));

        long quizId = created.get("quizId").asLong();
        assertThat(created.get("questionCount").asInt()).isEqualTo(2);
        Quiz quiz = quizRepository.findById(quizId).orElseThrow();
        assertThat(quiz.getTitle()).isEqualTo("Testul 1 — asemănător");
        assertThat(quiz.getStatus()).isEqualTo(QuizStatus.PUBLISHED);
        assertThat(quiz.getSchoolClass().getId()).isEqualTo(schoolClass.getId());
        assertThat(quiz.getTeacherId()).isEqualTo(prof.getId());
        assertThat(quiz.getFollowUpOfAttemptId()).isEqualTo(paper.getId());
        assertThat(quiz.isPracticeAllowed()).isFalse();

        List<QuizItem> items = itemRepository.findByQuizIdOrderByPosition(quizId);
        assertThat(items).hasSize(2);
        QuizItem copy = items.get(0); // in the paper's order, whatever order the picks came in
        assertThat(copy.getId()).isNotEqualTo(b1.getId());
        assertThat(copy.getStatement()).isEqualTo(b1.getStatement());
        assertThat(copy.getType()).isEqualTo(QuizItemType.SINGLE_CHOICE);
        assertThat(copy.getFollowUpOfItemId()).isEqualTo(q1.getId());
        assertThat(copy.getSection()).isNull();
        assertThat(copy.getEnChapter().getId()).isEqualTo(chX.getId());
        assertThat(optionRepository.findByItemIdOrderByPosition(copy.getId()))
                .extracting(QuizOption::getText, QuizOption::isCorrect)
                .containsExactly(org.assertj.core.groups.Tuple.tuple("14", true),
                        org.assertj.core.groups.Tuple.tuple("20", false));
        QuizItem problem = items.get(1);
        assertThat(problem.getType()).isEqualTo(QuizItemType.OPEN);
        assertThat(problem.getStatement()).isEqualTo(rY.getStatement());
        assertThat(problem.getFollowUpOfItemId()).isEqualTo(q3.getId());
        assertThat(problem.getEnChapter().getId()).isEqualTo(chY.getId());
        assertThat(partRepository.findByItemIdOrderByPosition(problem.getId())).hasSize(1);

        tx.executeWithoutResult(status -> {
            Assignment homework = assignmentRepository.findById(created.get("assignmentId").asLong()).orElseThrow();
            assertThat(homework.getQuiz().getId()).isEqualTo(quizId);
            assertThat(homework.getSchoolClass().getId()).isEqualTo(schoolClass.getId());
            assertThat(homework.isCatchUp()).isTrue();
            assertThat(homework.getStudentIds()).containsExactly(ana.getId());
            assertThat(recapRepository.findById(rY.getId()).orElseThrow().getQuizIds()).contains(quizId);
        });
        assertThat(auditRepository.findAll()).filteredOn(e -> e.getAction() == AuditAction.QUIZ_FOLLOW_UP
                        && Long.valueOf(quizId).equals(e.getEntityId()))
                .singleElement()
                .satisfies(e -> {
                    assertThat(e.getDetails()).contains("„" + testul1.getTitle() + "”").contains("2 întrebări")
                            .doesNotContain("Nume Ana");
                    assertThat(e.getStudentId()).isEqualTo(ana.getId());
                });

        // The student's bell says it is a test made for them - once, not a second time as ordinary homework.
        assertThat(notificationRepository.findAll()).filteredOn(n -> n.getUserId().equals(ana.getId()))
                .singleElement()
                .satisfies(n -> {
                    assertThat(n.getType()).isEqualTo(NotificationType.FOLLOWUP_ASSIGNED);
                    assertThat(n.getLink()).isEqualTo("/quizzes");
                    assertThat(n.getBody()).contains("Testul 1 — asemănător");
                });

        // Asked again, the test given now counts as seen: neither its questions nor its exercise come a second time.
        JsonNode again = json(mockMvc.perform(get(url(paper)).with(asProf())).andExpect(status().isOk()));
        assertThat(candidates(again.get("questions").get(0))).doesNotContain("QUESTION:" + b1.getId())
                .contains("RECAP:" + rX.getId());
        assertThat(candidates(again.get("questions").get(2))).containsExactly("QUESTION:" + b3.getId());
    }

    @Test
    void aTestForEveryStudentFollowsUpInTheStudentsClass() throws Exception {
        Quiz forAll = quiz("Pentru toți " + stamp, null, prof, true);
        QuizItem lost = grila(forAll, 0, "Calculează $8 - 2 \\cdot 2$.", chX, true);
        QuizAttempt attempt = graded(forAll, Map.of(lost, 0), Map.of());

        JsonNode created = json(create(asProf(), attempt, List.of(pick(lost, "QUESTION", b1.getId())))
                .andExpect(status().isCreated()));

        Quiz quiz = quizRepository.findById(created.get("quizId").asLong()).orElseThrow();
        assertThat(quiz.getSchoolClass().getId()).isEqualTo(schoolClass.getId());
    }

    @Test
    void aPaperOfAnArchivedClassFollowsUpInTheClassTheStudentIsInNow() throws Exception {
        classArchive.archive(schoolClass.getId());
        List<Map<String, Object>> picks = List.of(pick(q1, "QUESTION", b1.getId()));
        create(asProf(), paper, picks).andExpect(status().isBadRequest()); // in no class of this teacher any more

        SchoolClass now = new SchoolClass("Clasa nouă " + stamp, null);
        now.assignTeacher(prof.getId());
        now = classRepository.save(now);
        enrollmentRepository.save(new Enrollment(ana, now));
        JsonNode created = json(create(asProf(), paper, picks).andExpect(status().isCreated()));

        assertThat(quizRepository.findById(created.get("quizId").asLong()).orElseThrow().getSchoolClass().getId())
                .isEqualTo(now.getId());
    }

    @Test
    void onlyTheProposedReplacementsOfLostQuestionsAreAccepted() throws Exception {
        create(asProf(), paper, List.of(pick(q4, "QUESTION", b1.getId()))).andExpect(status().isBadRequest());
        create(asProf(), paper, List.of(pick(q1, "QUESTION", b2.getId()))).andExpect(status().isBadRequest());
        create(asProf(), paper, List.of(pick(q1, "QUESTION", seen.getId()))).andExpect(status().isBadRequest());
        create(asProf(), paper, List.of(pick(q1, "QUESTION", notMine.getId()))).andExpect(status().isBadRequest());
        create(asProf(), paper, List.of(pick(q1, "QUESTION", b1.getId()), pick(q2, "QUESTION", b1.getId())))
                .andExpect(status().isBadRequest());
        create(asProf(), paper, List.of(pick(q1, "QUESTION", b1.getId()), pick(q1, "RECAP", rX.getId())))
                .andExpect(status().isBadRequest());
        create(asProf(), paper, List.of()).andExpect(status().isBadRequest());

        assertThat(quizRepository.findByTeacherId(prof.getId())).noneMatch(q -> q.getTitle().endsWith("asemănător"));
    }

    @Test
    void aPaperStillBeingGradedCannotBeFollowedUpYet() throws Exception {
        QuizAttempt waiting = new QuizAttempt(testul1, ana);
        waiting.submit();
        waiting = attemptRepository.save(waiting);

        mockMvc.perform(get(url(waiting)).with(asProf())).andExpect(status().isConflict());
        create(asProf(), waiting, List.of(pick(q1, "QUESTION", b1.getId()))).andExpect(status().isConflict());
    }

    @Test
    void anotherTeachersPaperIsNotFoundAndStudentsHaveNoAccess() throws Exception {
        mockMvc.perform(get(url(paper)).with(as(bogdan, "TEACHER"))).andExpect(status().isNotFound());
        create(as(bogdan, "TEACHER"), paper, List.of(pick(q1, "QUESTION", b1.getId()))).andExpect(status().isNotFound());
        mockMvc.perform(get(url(paper)).with(as(ana, "STUDENT"))).andExpect(status().isForbidden());
        mockMvc.perform(get(url(paper) + "/comparison").with(as(bogdan, "TEACHER"))).andExpect(status().isNotFound());
        mockMvc.perform(get(url(paper) + "/comparison").with(as(ana, "STUDENT"))).andExpect(status().isForbidden());
    }

    // --- did it stick? ---

    private JsonNode comparison(QuizAttempt attempt) throws Exception {
        return json(mockMvc.perform(get(url(attempt) + "/comparison").with(asProf())).andExpect(status().isOk()));
    }

    @Test
    void comparesTheNewPaperQuestionByQuestionWithTheOneItFollowsUp() throws Exception {
        long quizId = json(create(asProf(), paper, List.of(pick(q1, "QUESTION", b1.getId()), pick(q3, "RECAP", rY.getId())))
                .andExpect(status().isCreated())).get("quizId").asLong();

        // Not written yet: the old paper lists the test, with nothing to compare.
        JsonNode before = comparison(paper);
        assertThat(before.get("followsUp").isNull()).isTrue();
        assertThat(before.get("followUps")).hasSize(1);
        JsonNode given = before.get("followUps").get(0);
        assertThat(given.get("quizId").asLong()).isEqualTo(quizId);
        assertThat(given.get("quizTitle").asString()).isEqualTo("Testul 1 — asemănător");
        assertThat(given.get("attemptId").isNull()).isTrue();
        assertThat(given.get("total").asInt()).isEqualTo(2);

        // Ana writes it: the grilă right this time, the problem still half wrong (2 of 5).
        Quiz followUp = quizRepository.findById(quizId).orElseThrow();
        List<QuizItem> items = itemRepository.findByQuizIdOrderByPosition(quizId);
        Long part = partRepository.findByItemIdOrderByPosition(items.get(1).getId()).getFirst().getId();
        QuizAttempt second = graded(followUp, Map.of(items.get(0), 5, items.get(1), 2), Map.of(part, 2));

        JsonNode after = comparison(second);
        JsonNode followsUp = after.get("followsUp");
        assertThat(followsUp.get("attemptId").asLong()).isEqualTo(paper.getId());
        assertThat(followsUp.get("quizTitle").asString()).isEqualTo(testul1.getTitle());
        assertThat(followsUp.get("understood").asInt()).isEqualTo(1);
        assertThat(followsUp.get("total").asInt()).isEqualTo(2);
        JsonNode pairs = followsUp.get("pairs");
        assertThat(pairs).hasSize(2);
        assertThat(pairs.get(0).get("oldNumber").asString()).isEqualTo("1");
        assertThat(pairs.get(0).get("oldAwarded").asInt()).isZero();
        assertThat(pairs.get(0).get("oldPoints").asInt()).isEqualTo(5);
        assertThat(pairs.get(0).get("oldStatement").asString()).isEqualTo(q1.getStatement());
        assertThat(pairs.get(0).get("newNumber").asString()).isEqualTo("1");
        assertThat(pairs.get(0).get("newAwarded").asInt()).isEqualTo(5);
        assertThat(pairs.get(0).get("newPoints").asInt()).isEqualTo(5);
        assertThat(pairs.get(1).get("oldNumber").asString()).isEqualTo("3");
        assertThat(pairs.get(1).get("oldAwarded").asInt()).isEqualTo(5);
        assertThat(pairs.get(1).get("oldPoints").asInt()).isEqualTo(10);
        assertThat(pairs.get(1).get("newNumber").asString()).isEqualTo("2");
        assertThat(pairs.get(1).get("newAwarded").asInt()).isEqualTo(2);
        assertThat(after.get("followUps")).isEmpty();

        // And the old paper now says how the test went.
        JsonNode old = comparison(paper).get("followUps").get(0);
        assertThat(old.get("attemptId").asLong()).isEqualTo(second.getId());
        assertThat(old.get("status").asString()).isEqualTo("GRADED");
        assertThat(old.get("understood").asInt()).isEqualTo(1);
        assertThat(old.get("total").asInt()).isEqualTo(2);
    }

    @Test
    void aQuestionStillToBeGradedIsNotCountedEitherWay() throws Exception {
        long quizId = json(create(asProf(), paper, List.of(pick(q3, "RECAP", rY.getId())))
                .andExpect(status().isCreated())).get("quizId").asLong();
        QuizAttempt handedIn = new QuizAttempt(quizRepository.findById(quizId).orElseThrow(), ana);
        handedIn.submit();
        handedIn = attemptRepository.save(handedIn);

        JsonNode followsUp = comparison(handedIn).get("followsUp");

        assertThat(followsUp.get("pairs").get(0).get("newAwarded").isNull()).isTrue();
        assertThat(followsUp.get("understood").asInt()).isZero();
        assertThat(followsUp.get("total").asInt()).isEqualTo(1);
    }

    @Test
    void anOrdinaryPaperHasNothingToCompare() throws Exception {
        JsonNode body = comparison(paper);

        assertThat(body.get("followsUp").isNull()).isTrue();
        assertThat(body.get("followUps")).isEmpty();
    }
}
