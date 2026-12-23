package ro.mathlms.dailyproblem;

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
import ro.mathlms.content.Enrollment;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.content.SchoolClass;
import ro.mathlms.content.SchoolClassRepository;
import ro.mathlms.dailyproblem.DailyProblemPool.Candidate;
import ro.mathlms.enchapter.EnArea;
import ro.mathlms.enchapter.EnChapter;
import ro.mathlms.enchapter.EnChapterRepository;
import ro.mathlms.mastery.EnMasteryService;
import ro.mathlms.quiz.AttemptMode;
import ro.mathlms.quiz.Quiz;
import ro.mathlms.quiz.QuizAttempt;
import ro.mathlms.quiz.QuizAttemptRepository;
import ro.mathlms.quiz.QuizAttemptService;
import ro.mathlms.quiz.QuizItem;
import ro.mathlms.quiz.QuizItemHint;
import ro.mathlms.quiz.QuizItemHintRepository;
import ro.mathlms.quiz.QuizItemRepository;
import ro.mathlms.quiz.QuizItemType;
import ro.mathlms.quiz.QuizOption;
import ro.mathlms.quiz.QuizOptionRepository;
import ro.mathlms.quiz.QuizRepository;
import ro.mathlms.recap.RecapExercise;
import ro.mathlms.recap.RecapExerciseRepository;
import ro.mathlms.recap.RecapPart;
import ro.mathlms.recap.RecapReview;
import ro.mathlms.recap.RecapService;
import ro.mathlms.review.ReviewAnswer;
import ro.mathlms.review.ReviewAnswerRepository;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.time.Instant;
import java.util.List;
import java.util.function.Consumer;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * „Problema zilei” on real Postgres: one problem a day from the chapters the student has worked on, weak ones first, that
 * gives away no test still to be written and touches no grade or level. Time passes by moving the stored moments back.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(properties = {"app.quiz.expiry-job.initial-delay-ms=3600000", "app.quiz.expiry-job.interval-ms=3600000"})
@AutoConfigureMockMvc
class DailyProblemIntegrationTest {

    private static final List<SimpleGrantedAuthority> STUDENT =
            List.of(new SimpleGrantedAuthority("ROLE_STUDENT"), new SimpleGrantedAuthority("STATUS_ACTIVE"));

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private UserRepository userRepository;
    @Autowired private SchoolClassRepository classRepository;
    @Autowired private EnrollmentRepository enrollmentRepository;
    @Autowired private QuizRepository quizRepository;
    @Autowired private QuizItemRepository itemRepository;
    @Autowired private QuizItemHintRepository hintRepository;
    @Autowired private QuizOptionRepository optionRepository;
    @Autowired private QuizAttemptService attemptService;
    @Autowired private QuizAttemptRepository attemptRepository;
    @Autowired private ReviewAnswerRepository reviewAnswerRepository;
    @Autowired private EnChapterRepository chapterRepository;
    @Autowired private RecapExerciseRepository recapRepository;
    @Autowired private RecapService recapService;
    @Autowired private EnMasteryService mastery;
    @Autowired private DailyProblemLog log;
    @Autowired private JdbcTemplate jdbc;

    private int next;
    private User ana;
    private SchoolClass clasa;
    private EnChapter fractii;
    private EnChapter radicali;
    private EnChapter puteri;
    private EnChapter arii;

    /** Ana: Fracții at 0%, Radicali at 100%, Arii never met. */
    @BeforeEach
    void setUp() {
        String stamp = String.valueOf(System.nanoTime());
        ana = userRepository.save(new User("ana." + stamp + "@scoala.ro", "Ana", Role.STUDENT));
        clasa = classRepository.save(new SchoolClass("Clasa " + stamp, null));
        enrollmentRepository.save(new Enrollment(ana, clasa));
        String base36 = "0000000" + Long.toString(System.nanoTime() / 100, 36).toUpperCase();
        String tail = base36.substring(base36.length() - 7);
        fractii = chapterRepository.save(new EnChapter("F" + tail, "Fracții", EnArea.ALGEBRA, 980, null));
        radicali = chapterRepository.save(new EnChapter("R" + tail, "Radicali", EnArea.ALGEBRA, 981, null));
        puteri = new EnChapter("P" + tail, "Puteri", EnArea.ALGEBRA, 982, null);
        puteri.placeIn(radicali.getId(), 40); // a section of Radicali
        puteri = chapterRepository.save(puteri);
        arii = chapterRepository.save(new EnChapter("A" + tail, "Arii", EnArea.GEOMETRY, 983, null));
        Quiz grile = quiz("Grile", null, true);
        answered(grile, 0, fractii, false);
        answered(grile, 1, fractii, false);
        answered(grile, 2, radicali, true);
        answered(grile, 3, radicali, true);
    }

    // ------------------------------------------------------------------------------------------------- which problem

    @Test
    void itComesFromTheWeakestChapterWithItsBarem() throws Exception {
        RecapExercise other = exercise(radicali, "Calculați radicalul.");
        RecapExercise first = exercise(fractii, "Fie fracția $\\frac{a}{b}$.");
        exercise(fractii, "O altă fracție.");

        JsonNode today = today();

        assertThat(recapService.get(first.getId()).seenBy()).isEqualTo(1); // the teacher sees it before making a test
        assertThat(recapService.get(other.getId()).seenBy()).isZero();

        assertThat(today.get("doneToday").asBoolean()).isFalse();
        JsonNode problem = today.get("problem");
        assertThat(problem.get("statement").asString()).isEqualTo(first.getStatement());
        assertThat(problem.get("chapter").get("title").asString()).isEqualTo("Fracții");
        assertThat(problem.get("again").asBoolean()).isFalse();
        assertThat(problem.get("itemId").isNull()).isTrue();
        assertThat(problem.get("points").isNull()).isTrue();
        assertThat(problem.get("parts")).hasSize(2);
        assertThat(problem.get("parts").get(0).get("label").asString()).isEqualTo("a");
        assertThat(problem.get("parts").get(0).get("solution").asString()).isEqualTo("a = 1\nRăspuns: 1");
        assertThat(problem.get("parts").get(1).get("label").asString()).isEqualTo("b");
    }

    @Test
    void aChapterThatGoesWellGivesOneWhenNoWeakOneHasAny() throws Exception {
        exercise(puteri, "Scrieți ca putere."); // linked to a section: it counts as its chapter, Radicali

        assertThat(statementToday()).isEqualTo("Scrieți ca putere.");
    }

    @Test
    void onlyApprovedExercisesWithTheirDrawingABaremAndAChapterTheStudentHasMet() throws Exception {
        exercise(arii, "Din alt capitol.");
        exercise(fractii, "Neaprobată.", e -> e.review(RecapReview.DRAFT, null, null));
        exercise(fractii, "Fără desen.", e -> e.markFigureMissing(true));
        exercise(fractii, "Fără barem.", e -> e.write("Fără barem.", null, null, null, List.of()));
        exercise(null, "Fără capitol.");

        JsonNode today = today();

        assertThat(today.get("problem").isNull()).isTrue();
        assertThat(today.get("doneToday").asBoolean()).isFalse();
        assertThat(log.of(ana.getId())).isEmpty();
    }

    @Test
    void theSameWordsInAChapterNotMetTakeNothingAway() throws Exception {
        exercise(arii, "Fie numerele.");
        exercise(fractii, "Fie numerele.");

        assertThat(statementToday()).isEqualTo("Fie numerele.");
    }

    @Test
    void aStudentWithoutAnyAnswersGetsNone() throws Exception {
        exercise(fractii, "Fie fracția.");
        User nou = userRepository.save(new User("nou." + System.nanoTime() + "@scoala.ro", "Nou", Role.STUDENT));

        assertThat(today(nou).get("problem").isNull()).isTrue();
    }

    // -------------------------------------------------------------------------------------------------- one a day

    @Test
    void itStaysTheSameUntilItIsFinishedAndTheNextOneComesTheDayAfter() throws Exception {
        exercise(fractii, "Prima.");
        exercise(fractii, "A doua.");
        long id = today().get("problem").get("id").asLong();
        daysPass(3);
        assertThat(today().get("problem").get("id").asLong()).isEqualTo(id);

        finish(id, "PARTIAL").andExpect(status().isNoContent());

        assertThat(today().get("doneToday").asBoolean()).isTrue();
        assertThat(today().get("problem").isNull()).isTrue();
        daysPass(1);
        assertThat(today().get("doneToday").asBoolean()).isFalse();
        assertThat(statementToday()).isEqualTo("A doua.");
    }

    @Test
    void oneNotFinishedComesBackAfterAWeekAndOneFinishedNeverDoes() throws Exception {
        exercise(fractii, "Singura.");
        finish(idToday(), "PARTIAL");
        daysPass(6);
        assertThat(today().get("problem").isNull()).isTrue();

        daysPass(2);
        JsonNode problem = today().get("problem");
        assertThat(problem.get("statement").asString()).isEqualTo("Singura.");
        assertThat(problem.get("again").asBoolean()).isTrue();

        finish(problem.get("id").asLong(), "CORRECT");
        daysPass(60);
        assertThat(today().get("problem").isNull()).isTrue();
    }

    @Test
    void thePageOpenedTwiceAtOnceKeepsOneProblem() {
        RecapExercise one = exercise(fractii, "Una.");
        RecapExercise two = exercise(fractii, "Două.");

        log.give(ana.getId(), new Candidate(null, one.getId(), fractii.getId(), false), Instant.now());
        log.give(ana.getId(), new Candidate(null, two.getId(), fractii.getId(), false), Instant.now());

        assertThat(log.of(ana.getId())).extracting(DailyProblemLog.Given::exerciseId).containsExactly(one.getId());
    }

    // ----------------------------------------------------------------------------------- tests still to be written

    @Test
    void anExerciseWaitsForAsLongAsATestForTheStudentsClassHasIt() throws Exception {
        Quiz draft = quiz("Lucrarea de luni", clasa, false);
        exercise(fractii, "Din lucrarea de luni.", e -> e.usedIn(draft.getId()));
        problem(draft, 0, null, "Din lucrarea de luni.", "1p");
        exercise(fractii, "Copiată  de mână."); // copied into the draft: known by its words
        problem(draft, 1, null, "copiată de mână.", "1p");

        assertThat(today().get("problem").isNull()).isTrue();

        draft.publish();
        draft.limitAttempts(1);
        quizRepository.save(draft);
        assertThat(today().get("problem").isNull()).isTrue();
        jdbc.update("delete from quiz_items where quiz_id = ?", draft.getId());
        assertThat(statementToday()).isEqualTo("Din lucrarea de luni.");
    }

    @Test
    void aTestForEveryoneKeepsItsExercisesTooWhileTheTestsOfOthersDoNotMatter() throws Exception {
        SchoolClass altaClasa = classRepository.save(new SchoolClass("Alta " + System.nanoTime(), null));
        User bob = userRepository.save(new User("bob." + System.nanoTime() + "@scoala.ro", "Bob", Role.STUDENT));
        problem(quiz("Pentru toți", null, false), 0, null, "Din testul pentru toți.", "1p");
        problem(quiz("Testul altei clase", altaClasa, false), 0, null, "A altei clase.", "1p");
        Quiz simularea = quiz("Simularea lui Bob", clasa, true); // on the class, but Bob's alone
        problem(simularea, 0, null, "Din simularea lui Bob.", "1p");
        QuizAttempt aLuiBob = new QuizAttempt(simularea, bob);
        aLuiBob.markSimulation(1L);
        attemptRepository.save(aLuiBob);
        exercise(fractii, "Din testul pentru toți.");
        exercise(fractii, "A altei clase.");
        exercise(fractii, "Din simularea lui Bob.");

        assertThat(statementToday()).isEqualTo("A altei clase.");
        finish(idToday(), "CORRECT");
        daysPass(1);
        assertThat(statementToday()).isEqualTo("Din simularea lui Bob.");
        finish(idToday(), "CORRECT");
        daysPass(1);
        assertThat(today().get("problem").isNull()).isTrue();
    }

    @Test
    void theProblemLeavesThePageOnceItIsPutInATestOrTakenBack() throws Exception {
        exercise(fractii, "Prima.");
        exercise(fractii, "A doua.");
        assertThat(statementToday()).isEqualTo("Prima.");

        problem(quiz("Lucrarea de mâine", clasa, false), 0, null, "Prima.", "1p");
        assertThat(statementToday()).isEqualTo("A doua.");

        jdbc.update("update recap_exercises set review = 'DRAFT' where statement = 'A doua.' and en_chapter_id = ?",
                fractii.getId());
        assertThat(today().get("problem").isNull()).isTrue();
        assertThat(log.of(ana.getId())).isEmpty(); // as if never given: it may come later
    }

    @Test
    void aProblemOfATestNotOpenForPracticeIsNeverGiven() throws Exception {
        Quiz test = quiz("Test", clasa, true);
        problem(test, 0, fractii, "Problema din test.", "1p");

        assertThat(today().get("problem").isNull()).isTrue();
    }

    // ------------------------------------------------------------------------------------------- problems of tests

    @Test
    void aProblemOfATestOpenForPracticeComesBeforeTheCollectionWithItsPointsAndHints() throws Exception {
        exercise(fractii, "Din culegere.");
        Quiz exersare = practiceTest();
        QuizItem item = problem(exersare, 0, fractii, "Din testul de exersat.", "2p - numitorul\n3p - rezultatul");
        problem(exersare, 1, fractii, "Fără barem.", null);
        hintRepository.save(new QuizItemHint(item, 1, "Adu la același numitor."));

        JsonNode problem = today().get("problem");

        assertThat(problem.get("statement").asString()).isEqualTo("Din testul de exersat.");
        assertThat(problem.get("itemId").asLong()).isEqualTo(item.getId());
        assertThat(problem.get("points").asInt()).isEqualTo(5);
        assertThat(problem.get("solution").asString()).startsWith("2p - numitorul");
        assertThat(problem.get("parts")).isEmpty();
        assertThat(problem.get("hints").get(0).asString()).isEqualTo("Adu la același numitor.");
    }

    @Test
    void aProblemOfATestNotFinishedGoesInTheNotebookAndComesBackUntilItIs() throws Exception {
        QuizItem item = problem(practiceTest(), 0, fractii, "Din testul de exersat.", "5p");
        finish(idToday(), "WRONG");
        assertThat(notebook(item)).isEqualTo("PRACTICE 0");
        assertThat(today().get("doneToday").asBoolean()).isTrue();

        daysPass(8);
        assertThat(today().get("problem").get("again").asBoolean()).isTrue();
        finish(idToday(), "CORRECT");
        assertThat(notebook(item)).isEqualTo("PRACTICE 1");

        daysPass(8);
        assertThat(today().get("problem").isNull()).isTrue();
    }

    @Test
    void aProblemLostInATestComesBackOnceTheTestIsHandedInForGood() throws Exception {
        Quiz test = quiz("Test", clasa, true);
        test.limitAttempts(1);
        test = quizRepository.save(test);
        QuizItem item = problem(test, 0, fractii, "Problema din test.", "5p");
        jdbc.update("""
                insert into mistake_entries (student_id, item_id, source, first_wrong_at, last_wrong_at)
                values (?, ?, 'TEST', now() - interval '9 days', now() - interval '9 days')""", ana.getId(), item.getId());
        Long attempt = attemptService.startAttempt(test.getId(), ana.getEmail(), AttemptMode.TEST).attemptId();
        assertThat(today().get("problem").isNull()).isTrue(); // they are writing it

        attemptService.submit(attempt, ana.getEmail());

        JsonNode problem = today().get("problem");
        assertThat(problem.get("itemId").asLong()).isEqualTo(item.getId());
        assertThat(problem.get("again").asBoolean()).isTrue();
    }

    // -------------------------------------------------------------------------------------------- what they say

    @Test
    void whatTheStudentSaysChangesNoLevel() throws Exception {
        exercise(fractii, "Fie fracția.");
        problem(practiceTest(), 0, fractii, "Din testul de exersat.", "5p");
        var before = mastery.forStudent(ana);

        finish(idToday(), "CORRECT");
        daysPass(1);
        finish(idToday(), "WRONG");

        assertThat(log.of(ana.getId())).hasSize(2).allMatch(g -> g.result() != null);
        assertThat(mastery.forStudent(ana)).isEqualTo(before);
        assertThat(jdbc.queryForObject("select count(*) from review_answers where student_id = ?", Integer.class,
                ana.getId())).isEqualTo(4);
    }

    @Test
    void theSameAnswerTwiceIsFineAnotherOneIsRefused() throws Exception {
        exercise(fractii, "Fie fracția.");
        long id = idToday();

        finish(id, "PARTIAL").andExpect(status().isNoContent());
        finish(id, "PARTIAL").andExpect(status().isNoContent());
        finish(id, "CORRECT").andExpect(status().isConflict())
                .andExpect(content().string(containsString("Ai spus deja cum ți-a ieșit problema de azi.")));

        assertThat(log.of(ana.getId())).singleElement().extracting(g -> g.result().name()).isEqualTo("PARTIAL");
    }

    @Test
    void onlyItsStudentFinishesItOrSeesItsDrawing() throws Exception {
        RecapExercise cub = exercise(fractii, "Cubul din figură.");
        recapService.attachImage(cub.getId(), new MockMultipartFile("file", "cub.png", "image/png", png()));
        JsonNode problem = today().get("problem");
        long id = problem.get("id").asLong();
        assertThat(problem.get("image").asString()).isNotBlank();
        User bob = userRepository.save(new User("bob." + System.nanoTime() + "@scoala.ro", "Bob", Role.STUDENT));

        image(id, as(ana)).andExpect(status().isOk()).andExpect(content().contentType(MediaType.IMAGE_PNG));
        image(id, as(bob)).andExpect(status().isNotFound());
        mockMvc.perform(post("/api/quiz/daily-problem/" + id + "/result").with(as(bob)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"result\":\"CORRECT\"}")).andExpect(status().isNotFound());
        mockMvc.perform(get("/api/quiz/daily-problem").with(user("prof@scoala.ro").roles("TEACHER")))
                .andExpect(status().isForbidden());
        mockMvc.perform(post("/api/quiz/daily-problem/" + id + "/result").with(as(ana)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{}")).andExpect(status().isBadRequest());
        assertThat(log.of(ana.getId())).singleElement().matches(g -> g.result() == null);
    }

    // -------------------------------------------------------------------------------------------------- helpers

    private RequestPostProcessor as(User who) {
        return user(who.getEmail()).authorities(STUDENT);
    }

    private JsonNode today() throws Exception {
        return today(ana);
    }

    private JsonNode today(User who) throws Exception {
        return objectMapper.readTree(mockMvc.perform(get("/api/quiz/daily-problem").with(as(who)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString(java.nio.charset.StandardCharsets.UTF_8));
    }

    private long idToday() throws Exception {
        return today().get("problem").get("id").asLong();
    }

    private String statementToday() throws Exception {
        return today().get("problem").get("statement").asString();
    }

    private ResultActions finish(long id, String result) throws Exception {
        return mockMvc.perform(post("/api/quiz/daily-problem/" + id + "/result").with(as(ana)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"result\":\"" + result + "\"}"));
    }

    private ResultActions image(long id, RequestPostProcessor who) throws Exception {
        return mockMvc.perform(get("/api/quiz/daily-problem/" + id + "/image?v=1").with(who));
    }

    /** Everything Ana did so far happened that much earlier. */
    private void daysPass(int days) {
        jdbc.update("update daily_problems set given_at = given_at - make_interval(days => ?),"
                + " answered_at = answered_at - make_interval(days => ?) where student_id = ?", days, days, ana.getId());
        jdbc.update("update mistake_entries set last_wrong_at = last_wrong_at - make_interval(days => ?),"
                + " last_correct_on = last_correct_on - ? where student_id = ?", days, days, ana.getId());
    }

    /** The notebook's row about the question: where the mistake came from and the right answers since. */
    private String notebook(QuizItem item) {
        return jdbc.queryForObject("select source || ' ' || correct_streak from mistake_entries where student_id = ? and item_id = ?",
                String.class, ana.getId(), item.getId());
    }

    private Quiz quiz(String title, SchoolClass forClass, boolean published) {
        Quiz quiz = new Quiz(title + " " + System.nanoTime(), null);
        quiz.assignToClass(forClass);
        if (published) {
            quiz.publish();
        }
        return quizRepository.save(quiz);
    }

    private Quiz practiceTest() {
        Quiz quiz = quiz("De exersat", clasa, true);
        quiz.allowPractice(true);
        return quizRepository.save(quiz);
    }

    private QuizItem problem(Quiz quiz, int position, EnChapter chapter, String statement, String barem) {
        QuizItem item = new QuizItem(quiz, position, QuizItemType.OPEN, statement, 5, barem);
        item.pointToEnChapter(chapter);
        return itemRepository.save(item);
    }

    /** One answer of Ana's to a grilă of the chapter, in the daily review. */
    private void answered(Quiz quiz, int position, EnChapter chapter, boolean right) {
        QuizItem item = new QuizItem(quiz, position, QuizItemType.SINGLE_CHOICE, "Grila " + position, 5, null);
        item.pointToEnChapter(chapter);
        item = itemRepository.save(item);
        QuizOption option = optionRepository.save(new QuizOption(item, 0, "varianta", right));
        reviewAnswerRepository.save(new ReviewAnswer(ana, item, option, right, Instant.now()));
    }

    private RecapExercise exercise(EnChapter chapter, String statement) {
        return exercise(chapter, statement, e -> { });
    }

    /** An approved exercise of the collection with two requirements, changed as the test needs. */
    private RecapExercise exercise(EnChapter chapter, String statement, Consumer<RecapExercise> change) {
        RecapExercise e = new RecapExercise("D" + System.nanoTime(), 1, ++next, RecapExercise.AI_AGREED);
        e.write(statement, null, null, null, List.of(
                new RecapPart("Aflați a.", "a = 1", "1", "1", true),
                new RecapPart("Aflați b.", "b = 2\nb este par", null, null, true)));
        e.pointToEnChapter(chapter);
        e.review(RecapReview.APPROVED, null, Instant.now());
        change.accept(e);
        return recapRepository.save(e);
    }

    private static byte[] png() throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(40, 30, BufferedImage.TYPE_INT_RGB), "png", out);
        return out.toByteArray();
    }
}
