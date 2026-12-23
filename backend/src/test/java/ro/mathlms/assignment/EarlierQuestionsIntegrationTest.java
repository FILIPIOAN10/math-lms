package ro.mathlms.assignment;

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
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.content.Book;
import ro.mathlms.content.BookRepository;
import ro.mathlms.content.Chapter;
import ro.mathlms.content.ChapterRepository;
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
import ro.mathlms.quiz.QuizItemRepository;
import ro.mathlms.quiz.QuizItemType;
import ro.mathlms.quiz.QuizOption;
import ro.mathlms.quiz.QuizOptionRepository;
import ro.mathlms.quiz.QuizRepository;
import ro.mathlms.quiz.QuizStatus;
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
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * „Întrebări din capitole mai vechi” on real Postgres, over HTTP, as the class's teacher: what a homework is offered from
 * the tests the class wrote, and what it holds once it is given.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(properties = {"app.quiz.expiry-job.initial-delay-ms=3600000", "app.quiz.expiry-job.interval-ms=3600000"})
@AutoConfigureMockMvc
class EarlierQuestionsIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private UserRepository userRepository;
    @Autowired private SchoolClassRepository classRepository;
    @Autowired private EnrollmentRepository enrollmentRepository;
    @Autowired private BookRepository bookRepository;
    @Autowired private ChapterRepository classChapterRepository;
    @Autowired private EnChapterRepository chapterRepository;
    @Autowired private QuizRepository quizRepository;
    @Autowired private QuizItemRepository itemRepository;
    @Autowired private QuizOptionRepository optionRepository;
    @Autowired private QuizAttemptRepository attemptRepository;
    @Autowired private ItemResponseRepository responseRepository;
    @Autowired private AssignmentRepository assignmentRepository;
    @Autowired private JdbcTemplate jdbc;

    private String stamp;
    private User prof;
    private List<User> students; // four
    private SchoolClass schoolClass;
    private EnChapter fractii;
    private EnChapter radicali;
    private EnChapter arii;

    @BeforeEach
    void setUp() {
        stamp = String.valueOf(System.nanoTime());
        prof = account("prof", Role.TEACHER);
        schoolClass = new SchoolClass("Clasa e" + stamp, null);
        schoolClass.assignTeacher(prof.getId());
        schoolClass = classRepository.save(schoolClass);
        students = Stream.of("ana", "ion", "dan", "eva").map(this::student).toList();
        fractii = chapterRepository.save(new EnChapter(code("F"), "Fracții", EnArea.ALGEBRA, 940, null));
        radicali = chapterRepository.save(new EnChapter(code("R"), "Radicali", EnArea.ALGEBRA, 941, null));
        arii = chapterRepository.save(new EnChapter(code("G"), "Arii", EnArea.GEOMETRY, 942, null));
    }

    // Base 36 of nanoTime/100, left-padded: see ChapterPracticeIntegrationTest.
    private String code(String letter) {
        String base36 = "0000000" + Long.toString(System.nanoTime() / 100, 36).toUpperCase();
        return letter + base36.substring(base36.length() - 7);
    }

    private User account(String who, Role role) {
        User user = User.registerLocal(who + "." + stamp + "@scoala.ro", "Nume " + who, "HASH", role);
        user.verifyEmail();
        user.approve(role);
        return userRepository.save(user);
    }

    private User student(String who) {
        User student = account(who, Role.STUDENT);
        enrollmentRepository.save(new Enrollment(student, schoolClass));
        return student;
    }

    private Quiz test(String title) {
        Quiz quiz = new Quiz(title + " " + stamp, null);
        quiz.assignToClass(schoolClass);
        quiz.ownedBy(prof.getId());
        return quizRepository.save(quiz);
    }

    private QuizItem grila(Quiz quiz, int position, EnChapter chapter, int points) {
        QuizItem item = new QuizItem(quiz, position, QuizItemType.SINGLE_CHOICE,
                "Întrebarea " + position + " din " + quiz.getTitle(), points, "Rezolvare");
        item.pointToEnChapter(chapter);
        item = itemRepository.save(item);
        optionRepository.save(new QuizOption(item, 0, "bine", true));
        optionRepository.save(new QuizOption(item, 1, "greșit", false));
        return item;
    }

    private QuizItem problem(Quiz quiz, int position, EnChapter chapter) {
        QuizItem item = new QuizItem(quiz, position, QuizItemType.OPEN, "Problema din " + quiz.getTitle(), 10, "Barem");
        item.pointToEnChapter(chapter);
        return itemRepository.save(item);
    }

    /** The question and which of those who wrote the test knew it: the {@code from}-th up to, not with, the {@code to}-th. */
    private record Knew(QuizItem item, int from, int to) {
    }

    private static Knew knew(QuizItem item, int first) {
        return new Knew(item, 0, first);
    }

    private void handedIn(Quiz quiz, int daysAgo, List<User> who, Knew... questions) {
        Instant at = Instant.now().minus(daysAgo, ChronoUnit.DAYS);
        for (int n = 0; n < who.size(); n++) {
            int student = n;
            QuizAttempt attempt = new QuizAttempt(quiz, who.get(n), at.minusSeconds(1800));
            attempt.submit(at);
            attempt.markGraded(Stream.of(questions).filter(q -> student >= q.from() && student < q.to())
                    .mapToInt(q -> q.item().getPoints()).sum());
            attempt = attemptRepository.save(attempt);
            for (Knew q : questions) {
                boolean right = student >= q.from() && student < q.to();
                ItemResponse response = new ItemResponse(attempt, q.item());
                response.answerSingleChoice(optionRepository.findByItemIdOrderByPosition(q.item().getId()).stream()
                        .filter(o -> o.isCorrect() == right).findFirst().orElseThrow());
                response.gradeAuto(right, right ? q.item().getPoints() : 0);
                responseRepository.save(response);
            }
        }
    }

    /** The new homework, not given yet: two grile of 2 points about areas. */
    private Quiz homework() {
        Quiz homework = test("Tema nouă " + System.nanoTime());
        grila(homework, 0, arii, 2);
        grila(homework, 1, arii, 2);
        return homework;
    }

    private static RequestPostProcessor as(User account) {
        return user(account.getEmail()).authorities(new SimpleGrantedAuthority("ROLE_" + account.getRole()),
                new SimpleGrantedAuthority("STATUS_ACTIVE"));
    }

    private JsonNode json(ResultActions result) throws Exception {
        return objectMapper.readTree(result.andReturn().getResponse().getContentAsString());
    }

    private JsonNode offered(MockHttpServletRequestBuilder request) throws Exception {
        return json(mockMvc.perform(request.with(as(prof))).andExpect(status().isOk()));
    }

    private MockHttpServletRequestBuilder earlier() {
        return get("/api/admin/classes/" + schoolClass.getId() + "/earlier-questions");
    }

    private JsonNode offered(Quiz homework) throws Exception {
        return offered(earlier().param("quizId", homework.getId().toString()));
    }

    private static List<Long> ids(JsonNode offered) {
        List<Long> ids = new ArrayList<>();
        offered.get("questions").forEach(q -> ids.add(q.get("itemId").asLong()));
        return ids;
    }

    private ResultActions give(Quiz homework, Instant dueAt, List<Long> earlier) throws Exception {
        return mockMvc.perform(post("/api/admin/quizzes/" + homework.getId() + "/publish-and-assign")
                .with(as(prof)).with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("schoolClassId", schoolClass.getId(),
                        "dueAt", dueAt.toString(), "earlierItemIds", earlier))));
    }

    private static Instant inTwoDays() {
        return Instant.now().plus(2, ChronoUnit.DAYS);
    }

    private List<QuizItem> items(Quiz quiz) {
        return itemRepository.findByQuizIdOrderByPosition(quiz.getId());
    }

    // ---------------------------------------------------------------- what is offered

    @Test
    void offersTheGrileOfOldChaptersWithHowTheClassDid() throws Exception {
        Quiz autumn = test("Toamnă");
        QuizItem fractions = grila(autumn, 0, fractii, 5);
        QuizItem roots = grila(autumn, 1, radicali, 5);
        QuizItem areas = grila(autumn, 2, arii, 5); // what the new homework is about
        problem(autumn, 3, fractii);                // solved on paper: the teacher would have to mark it again
        handedIn(autumn, 40, students.subList(0, 3), knew(fractions, 1), knew(roots, 3), knew(areas, 1));

        JsonNode offered = offered(homework());

        assertThat(ids(offered)).containsExactly(fractions.getId(), roots.getId()); // the one they knew worse first
        assertThat(offered.get("timed").asBoolean()).isFalse();
        JsonNode first = offered.get("questions").get(0);
        assertThat(first.get("statement").asString()).isEqualTo(fractions.getStatement());
        assertThat(first.get("chapter").asString()).isEqualTo(fractii.getCode() + " · Fracții");
        assertThat(first.get("knew").asInt()).isEqualTo(1);
        assertThat(first.get("students").asInt()).isEqualTo(3); // one was missing
        assertThat(Instant.parse(first.get("metAt").asString())).isBefore(Instant.now().minus(39, ChronoUnit.DAYS));
    }

    @Test
    void aTestOnlyOneWroteOrOneFromThisWeekGivesNothing() throws Exception {
        Quiz one = test("Doar Ana");
        handedIn(one, 40, students.subList(0, 1), knew(grila(one, 0, fractii, 5), 1));
        Quiz recent = test("Săptămâna asta");
        handedIn(recent, 5, students, knew(grila(recent, 0, radicali, 5), 2));

        assertThat(ids(offered(homework()))).isEmpty();
    }

    @Test
    void aChapterTheClassHasAsHomeworkNowIsLeftOut() throws Exception {
        Quiz autumn = test("Toamnă");
        QuizItem fractions = grila(autumn, 0, fractii, 5);
        QuizItem roots = grila(autumn, 1, radicali, 5);
        handedIn(autumn, 40, students, knew(fractions, 2), knew(roots, 2));
        Quiz now = test("Tema de acum");
        grila(now, 0, fractii, 5);
        assignmentRepository.save(new Assignment(now, schoolClass, inTwoDays(), Instant.now()));

        assertThat(ids(offered(homework()))).containsExactly(roots.getId());
    }

    /** The AI import offers them before the test exists: it says what the test will be about, a section counts too. */
    @Test
    void aTestStillBeingMadeIsDescribedByItsChapters() throws Exception {
        EnChapter section = new EnChapter(code("S"), "Fracții echivalente", EnArea.ALGEBRA, 943, null);
        section.placeIn(fractii.getId(), null);
        section = chapterRepository.save(section);
        Quiz autumn = test("Toamnă");
        QuizItem fractions = grila(autumn, 0, fractii, 5);
        QuizItem roots = grila(autumn, 1, radicali, 5);
        handedIn(autumn, 40, students, knew(fractions, 1), knew(roots, 2));

        assertThat(ids(offered(earlier()))).containsExactly(fractions.getId(), roots.getId());
        assertThat(ids(offered(earlier().param("enChapterIds", section.getId().toString())))).containsExactly(roots.getId());
    }

    /** A class that does not work by the EN chapters: those of its own book count, a question's or its test's. */
    @Test
    void theClassesOwnChaptersCountWhenAQuestionHasNoEnChapter() throws Exception {
        Book book = bookRepository.save(new Book(schoolClass, "Algebra " + stamp, null));
        Chapter powers = classChapterRepository.save(new Chapter(book, "Puteri", null));
        Chapter divisors = classChapterRepository.save(new Chapter(book, "Divizibilitate", null));
        Quiz autumn = test("Toamnă");
        autumn.tagChapter(divisors);
        autumn = quizRepository.save(autumn);
        QuizItem ofDivisors = grila(autumn, 0, null, 5);
        QuizItem ofPowers = grila(autumn, 1, null, 5);
        ofPowers.tagChapter(powers);
        ofPowers = itemRepository.save(ofPowers);
        handedIn(autumn, 40, students, knew(ofDivisors, 1), knew(ofPowers, 2));

        JsonNode offered = offered(earlier());
        assertThat(ids(offered)).containsExactly(ofDivisors.getId(), ofPowers.getId());
        assertThat(offered.get("questions").get(0).get("chapter").asString()).isEqualTo("Divizibilitate");
        assertThat(ids(offered(earlier().param("chapterId", powers.getId().toString())))).containsExactly(ofDivisors.getId());

        Quiz homework = test("Tema nouă");
        homework.tagChapter(divisors);
        grila(quizRepository.save(homework), 0, null, 2);
        assertThat(ids(offered(homework))).containsExactly(ofPowers.getId());

        give(homework, inTwoDays(), List.of(ofPowers.getId())).andExpect(status().isCreated());
        assertThat(items(homework).getLast().getChapter().getId()).isEqualTo(powers.getId()); // not the homework's own
    }

    @Test
    void anEnPaperAnEmptyTestAndOneAlreadyGivenOrOpenedTakeNoMore() throws Exception {
        Quiz autumn = test("Toamnă");
        QuizItem fractions = grila(autumn, 0, fractii, 5);
        handedIn(autumn, 40, students, knew(fractions, 2));
        Quiz paper = test("Simulare EN");
        QuizItem subject = grila(paper, 0, arii, 5);
        subject.placeInSection("SUBIECTUL I");
        itemRepository.save(subject);
        Quiz opened = homework();
        attemptRepository.save(new QuizAttempt(opened, students.getFirst()));
        SchoolClass parallel = new SchoolClass("Clasa p" + stamp, null);
        parallel.assignTeacher(prof.getId());
        parallel = classRepository.save(parallel);
        Quiz theirs = homework(); // more questions would reach the other class too
        assignmentRepository.save(new Assignment(theirs, parallel, inTwoDays(), Instant.now()));

        assertThat(ids(offered(homework()))).containsExactly(fractions.getId());
        assertThat(ids(offered(paper))).isEmpty();
        assertThat(ids(offered(opened))).isEmpty();
        assertThat(ids(offered(theirs))).isEmpty();
        assertThat(ids(offered(test("Gol")))).isEmpty();
    }

    @Test
    void aTestWithATimeLimitSaysSo() throws Exception {
        Quiz homework = homework();
        homework.changeTimeLimit(30);
        quizRepository.save(homework);

        assertThat(offered(homework).get("timed").asBoolean()).isTrue();
    }

    @Test
    void anotherTeachersTestIsNotOffered() throws Exception {
        Quiz global = new Quiz("Al altcuiva " + stamp, null);
        global.ownedBy(account("alt", Role.TEACHER).getId());
        global = quizRepository.save(global);
        handedIn(global, 40, students, knew(grila(global, 0, fractii, 5), 2));

        assertThat(ids(offered(homework()))).isEmpty();
    }

    /** The best students of the test agree on another answer: the marked one is probably a slip, so it is not repeated. */
    @Test
    void aQuestionWhoseMarkedAnswerLooksWrongStaysOut() throws Exception {
        List<User> eight = new ArrayList<>(students);
        Stream.of("fifth", "sixth", "seventh", "eighth").map(this::student).forEach(eight::add);
        Quiz autumn = test("Toamnă");
        QuizItem good = grila(autumn, 0, fractii, 5);
        QuizItem alsoGood = grila(autumn, 1, radicali, 5);
        QuizItem slip = grila(autumn, 2, radicali, 5);
        handedIn(autumn, 40, eight, knew(good, 5), knew(alsoGood, 5), new Knew(slip, 5, 8));

        assertThat(ids(offered(homework()))).containsExactlyInAnyOrder(good.getId(), alsoGood.getId());
    }

    // ---------------------------------------------------------------- what the homework holds

    @Test
    void theChosenOnesAreAskedAtTheEndOfTheHomework() throws Exception {
        Quiz autumn = test("Toamnă");
        QuizItem fractions = grila(autumn, 0, fractii, 5);
        QuizItem roots = grila(autumn, 1, radicali, 5);
        handedIn(autumn, 40, students, knew(fractions, 2), knew(roots, 2));
        Quiz homework = homework();
        problem(homework, 2, arii);

        give(homework, inTwoDays(), List.of(roots.getId(), fractions.getId())).andExpect(status().isCreated());

        List<QuizItem> items = items(homework);
        assertThat(items).hasSize(5);
        QuizItem copy = items.get(3);
        assertThat(copy.getStatement()).isEqualTo(roots.getStatement());
        assertThat(copy.getSolution()).isEqualTo("Rezolvare");
        assertThat(copy.getSection()).isEqualTo(EarlierQuestionsService.SECTION);
        assertThat(copy.getPoints()).isEqualTo(2); // what the homework's own grile weigh, not the 5 of the old test
        assertThat(copy.getEnChapter().getId()).isEqualTo(radicali.getId());
        assertThat(copy.questionId()).isEqualTo(roots.getId());
        assertThat(optionRepository.findByItemIdOrderByPosition(copy.getId())).extracting(QuizOption::isCorrect)
                .containsExactly(true, false);
        assertThat(items.get(4).questionId()).isEqualTo(fractions.getId());
        assertThat(items.subList(0, 3)).allSatisfy(own -> assertThat(own.getSection()).isNull());
        assertThat(quizRepository.findById(homework.getId()).orElseThrow().getStatus()).isEqualTo(QuizStatus.PUBLISHED);
        assertThat(assignmentRepository.existsByQuizIdAndSchoolClassIdAndCatchUpFalse(homework.getId(), schoolClass.getId()))
                .isTrue();
        assertThat(jdbc.queryForList("select details from admin_audit_log where action = 'QUESTION_ADDED' and entity_id = ?",
                String.class, homework.getId())).containsExactly("2 întrebări din capitole mai vechi, câte 2 p, la sfârșit");

        assertThat(ids(offered(homework))).isEmpty(); // it has them already
        JsonNode bank = json(mockMvc.perform(get("/api/admin/question-bank").param("q", roots.getStatement()).with(as(prof)))
                .andExpect(status().isOk()));
        assertThat(bank.get("items")).hasSize(1); // the older one, not its copy too
        assertThat(bank.get("items").get(0).get("itemId").asLong()).isEqualTo(roots.getId());
    }

    /** Asked a third time: the class had it last in the homework, and it is still the same question of autumn. */
    @Test
    void aQuestionAlreadyAskedAgainComesFromItsLastTimeAndKeepsItsOrigin() throws Exception {
        Quiz autumn = test("Toamnă");
        QuizItem fractions = grila(autumn, 0, fractii, 5);
        handedIn(autumn, 120, students, knew(fractions, 2));
        Quiz winter = homework();
        give(winter, inTwoDays(), List.of(fractions.getId())).andExpect(status().isCreated());
        QuizItem copy = items(winter).getLast();
        jdbc.update("update assignments set due_at = now() - interval '30 days' where quiz_id = ?", winter.getId());
        handedIn(winter, 30, students, knew(copy, 3));
        Quiz spring = test("Primăvară");
        grila(spring, 0, radicali, 3);

        JsonNode offered = offered(spring);
        assertThat(ids(offered)).contains(copy.getId()).doesNotContain(fractions.getId());
        give(spring, inTwoDays(), List.of(copy.getId())).andExpect(status().isCreated());

        assertThat(items(spring).getLast().questionId()).isEqualTo(fractions.getId());
    }

    @Test
    void aRefusedHomeworkAddsNothing() throws Exception {
        Quiz autumn = test("Toamnă");
        QuizItem fractions = grila(autumn, 0, fractii, 5);
        QuizItem paper = problem(autumn, 1, fractii);
        Quiz homework = homework();

        give(homework, Instant.now().minus(1, ChronoUnit.HOURS), List.of(fractions.getId())).andExpect(status().isBadRequest());
        give(homework, inTwoDays(), List.of(fractions.getId(), paper.getId())).andExpect(status().isBadRequest());

        assertThat(items(homework)).hasSize(2);
        assertThat(quizRepository.findById(homework.getId()).orElseThrow().getStatus()).isEqualTo(QuizStatus.DRAFT);
    }
}
