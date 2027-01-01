package ro.mathlms.mistakes;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import ro.mathlms.mistakes.MistakeDtos.SummaryDto;
import ro.mathlms.mistakes.MistakeDtos.ChapterCountDto;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.support.TransactionTemplate;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.mistakes.MistakeDtos.MistakeDto;
import ro.mathlms.mistakes.MistakeDtos.NotebookDto;
import ro.mathlms.quiz.AttemptMode;
import ro.mathlms.quiz.EnChapterLinks;
import ro.mathlms.quiz.ItemResponseRepository;
import ro.mathlms.quiz.Quiz;
import ro.mathlms.quiz.QuizAttemptRepository;
import ro.mathlms.quiz.AttemptGradingService;
import ro.mathlms.quiz.QuizAttemptService;
import ro.mathlms.quiz.QuizItem;
import ro.mathlms.quiz.QuizItemPartRepository;
import ro.mathlms.quiz.QuizItemRepository;
import ro.mathlms.quiz.QuizItemType;
import ro.mathlms.quiz.QuizOption;
import ro.mathlms.quiz.QuizOptionRepository;
import ro.mathlms.quiz.QuizRepository;
import ro.mathlms.quiz.StudentQuizDtos.StartedAttemptDto;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.time.Clock;
import java.time.LocalDate;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Caietul de greșeli (6.1) on real Postgres: what goes in, when it is learned, what stays hidden, who sees what. */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(properties = {"app.quiz.expiry-job.initial-delay-ms=3600000", "app.quiz.expiry-job.interval-ms=3600000"})
@AutoConfigureMockMvc
class MistakeNotebookIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private UserRepository userRepository;
    @Autowired private QuizRepository quizRepository;
    @Autowired private QuizItemRepository itemRepository;
    @Autowired private QuizOptionRepository optionRepository;
    @Autowired private QuizItemPartRepository partRepository;
    @Autowired private QuizAttemptRepository attemptRepository;
    @Autowired private ItemResponseRepository responseRepository;
    @Autowired private QuizAttemptService attemptService;
    @Autowired private AttemptGradingService grading;
    @Autowired private MistakeNotebookService notebook;
    @Autowired private EnChapterLinks enChapterLinks;
    @Autowired private NamedParameterJdbcTemplate jdbc;
    @Autowired private TransactionTemplate tx;

    private User ana;

    @BeforeEach
    void setUp() {
        ana = userRepository.save(new User("ana." + System.nanoTime() + "@scoala.ro", "Ana Pop", Role.STUDENT));
    }

    private Quiz test(Integer maxAttempts) {
        Quiz q = new Quiz("Test " + System.nanoTime(), null);
        q.limitAttempts(maxAttempts);
        q.publish();
        return quizRepository.save(q);
    }

    private QuizItem grila(Quiz quiz, int position) {
        QuizItem item = itemRepository.save(new QuizItem(quiz, position, QuizItemType.SINGLE_CHOICE,
                "Cât face 2+" + position + "?", 5, "Rezolvarea " + position));
        optionRepository.save(new QuizOption(item, 0, "bine", true));
        optionRepository.save(new QuizOption(item, 1, "greșit", false));
        return item;
    }

    private QuizItem problem(Quiz quiz, int position) {
        return itemRepository.save(new QuizItem(quiz, position, QuizItemType.OPEN, "Problema " + position, 5,
                "Baremul problemei"));
    }

    private Long option(QuizItem item, boolean correct) {
        return optionRepository.findByItemIdOrderByPosition(item.getId()).stream()
                .filter(o -> o.isCorrect() == correct).findFirst().orElseThrow().getId();
    }

    private Long handIn(Quiz quiz, QuizItem item, boolean right) {
        StartedAttemptDto attempt = attemptService.startAttempt(quiz.getId(), ana.getEmail(), AttemptMode.TEST);
        attemptService.saveResponse(attempt.attemptId(), item.getId(), option(item, right), ana.getEmail());
        attemptService.submit(attempt.attemptId(), ana.getEmail());
        return attempt.attemptId();
    }

    private NotebookDto all() {
        return notebook.notebook(ana.getEmail(), "all", null);
    }

    private List<MistakeDto> entries(NotebookDto dto) {
        return dto.chapters().stream().flatMap(c -> c.entries().stream()).toList();
    }

    /** The service on a fixed day (school time 10:00), each call in a transaction. */
    private MistakeNotebookService on(LocalDate day) {
        Clock clock = Clock.fixed(day.atTime(10, 0).atZone(MistakeNotebookService.ZONE).toInstant(),
                MistakeNotebookService.ZONE);
        return new MistakeNotebookService(jdbc, userRepository, itemRepository, optionRepository, partRepository,
                attemptRepository, responseRepository, enChapterLinks, quizRepository, clock);
    }

    @Test
    void aWrongGrilaInAGradedTestGoesInOnceEvenWhenGotWrongAgain() {
        Quiz quiz = test(null); // no limit: always a retake left, so the key is hidden
        QuizItem item = grila(quiz, 1);
        handIn(quiz, item, false);
        handIn(quiz, item, false);

        List<MistakeDto> entries = entries(all());
        assertThat(entries).hasSize(1);
        assertThat(entries.get(0).source()).isEqualTo("TEST");
        assertThat(entries.get(0).itemId()).isEqualTo(item.getId());
        assertThat(entries.get(0).selectedOptionId()).isEqualTo(option(item, false));
    }

    @Test
    void twoRightAnswersTheSameDayCountOnceTheNextDayLearnsIt() {
        Quiz quiz = test(1);
        QuizItem item = grila(quiz, 1);
        handIn(quiz, item, false);
        LocalDate monday = LocalDate.of(2027, 3, 1);

        tx.executeWithoutResult(s -> on(monday).recordCorrect(ana.getId(), item.getId()));
        MistakeNotebookService.Outcome same = tx.execute(s -> on(monday).recordCorrect(ana.getId(), item.getId()));
        assertThat(same.correctStreak()).isEqualTo(1);
        assertThat(same.learned()).isFalse();

        MistakeNotebookService.Outcome next = tx.execute(s -> on(monday.plusDays(1)).recordCorrect(ana.getId(), item.getId()));
        assertThat(next.learned()).isTrue();
        assertThat(next.learnedNow()).isTrue();
        assertThat(notebook.notebook(ana.getEmail(), "learned", null).learned()).isEqualTo(1);
        assertThat(notebook.notebook(ana.getEmail(), "open", null).open()).isZero();
    }

    /** A question asked again in a later homework (V124): one mistake, whichever copy is answered. */
    @Test
    void aQuestionAskedAgainInALaterTestStaysOneMistake() {
        Quiz autumn = test(1);
        QuizItem older = grila(autumn, 1);
        handIn(autumn, older, false);
        Quiz winter = test(1);
        QuizItem again = grila(winter, 1);
        again.repeat(older);
        again = itemRepository.save(again);

        handIn(winter, again, true);
        assertThat(entries(all())).singleElement().satisfies(entry -> {
            assertThat(entry.itemId()).isEqualTo(older.getId());
            assertThat(entry.correctStreak()).isEqualTo(1);
        });

        Long copy = again.getId();
        tx.executeWithoutResult(s -> on(LocalDate.of(2027, 3, 1))
                .recordWrong(ana.getId(), copy, MistakeSource.REVIEW, null));
        assertThat(entries(all())).singleElement().satisfies(entry -> assertThat(entry.correctStreak()).isZero());

        QuizItem other = grila(winter, 2); // a question of its own still gets its own row
        tx.executeWithoutResult(s -> on(LocalDate.of(2027, 3, 1))
                .recordWrong(ana.getId(), other.getId(), MistakeSource.REVIEW, null));
        assertThat(entries(all())).extracting(MistakeDto::itemId).containsExactlyInAnyOrder(older.getId(), other.getId());
    }

    /** The same when the copy was the first one got wrong: another copy, or the older question, is that mistake too. */
    @Test
    void aMistakeMadeOnACopyIsTheSameOneInAnyOther() {
        Quiz autumn = test(1);
        QuizItem older = grila(autumn, 1);
        handIn(autumn, older, true);
        Quiz winter = test(1);
        QuizItem copy = grila(winter, 1);
        copy.repeat(older);
        Long firstWrong = itemRepository.save(copy).getId();
        handIn(winter, copy, false);
        Quiz spring = test(1);
        QuizItem another = grila(spring, 1);
        another.repeat(copy);
        another = itemRepository.save(another);

        handIn(spring, another, true);
        assertThat(entries(all())).singleElement().satisfies(entry -> {
            assertThat(entry.itemId()).isEqualTo(firstWrong);
            assertThat(entry.correctStreak()).isEqualTo(1);
        });

        tx.executeWithoutResult(s -> on(LocalDate.of(2027, 3, 1))
                .recordWrong(ana.getId(), older.getId(), MistakeSource.REVIEW, null));
        assertThat(entries(all())).singleElement().satisfies(entry -> {
            assertThat(entry.itemId()).isEqualTo(firstWrong);
            assertThat(entry.correctStreak()).isZero();
        });
    }

    @Test
    void aWrongAnswerAfterLearnedBringsItBack() {
        Quiz quiz = test(1);
        QuizItem item = grila(quiz, 1);
        handIn(quiz, item, false);
        LocalDate day = LocalDate.of(2027, 3, 1);
        tx.executeWithoutResult(s -> on(day).recordCorrect(ana.getId(), item.getId()));
        tx.executeWithoutResult(s -> on(day.plusDays(2)).recordCorrect(ana.getId(), item.getId()));

        tx.executeWithoutResult(s -> on(day.plusDays(3)).recordWrong(ana.getId(), item.getId(), MistakeSource.REVIEW, null));

        MistakeDto entry = entries(all()).get(0);
        assertThat(entry.learned()).isFalse();
        assertThat(entry.correctStreak()).isZero();
    }

    @Test
    void aRightAnswerToAQuestionNeverGotWrongAddsNothing() {
        Quiz quiz = test(1);
        QuizItem item = grila(quiz, 1);
        handIn(quiz, item, true);

        assertThat(all().chapters()).isEmpty();
    }

    @Test
    void whileANewAttemptIsOpenTheSolutionStaysHiddenAndRetryIsRefused() throws Exception {
        Quiz quiz = test(2);
        QuizItem item = grila(quiz, 1);
        handIn(quiz, item, false);
        assertThat(entries(all()).get(0).keyHidden()).isFalse(); // graded: the key shows, attempts left or not
        attemptService.startAttempt(quiz.getId(), ana.getEmail(), AttemptMode.TEST);

        MistakeDto entry = entries(all()).get(0);
        assertThat(entry.keyHidden()).isTrue();
        assertThat(entry.solution()).isNull();
        assertThat(entry.options()).allSatisfy(o -> assertThat(o.correct()).isNull());

        mockMvc.perform(post("/api/student/mistakes/" + entry.id() + "/retry").with(csrf())
                        .with(user(ana.getEmail()).authorities(() -> "ROLE_STUDENT", () -> "STATUS_ACTIVE")))
                .andExpect(status().isConflict());
    }

    @Test
    void aRetryIsCheckedAtOnceAndShowsTheKeyOnceNoRetakeIsLeft() throws Exception {
        Quiz quiz = test(1);
        QuizItem item = grila(quiz, 1);
        handIn(quiz, item, false);
        MistakeDto entry = entries(all()).get(0);
        assertThat(entry.keyHidden()).isFalse();
        assertThat(entry.solution()).isEqualTo("Rezolvarea 1");

        mockMvc.perform(post("/api/student/mistakes/" + entry.id() + "/retry").with(csrf())
                        .with(user(ana.getEmail()).authorities(() -> "ROLE_STUDENT", () -> "STATUS_ACTIVE")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.options[0].correct").doesNotExist());
        mockMvc.perform(post("/api/student/mistakes/" + entry.id() + "/answer").with(csrf())
                        .with(user(ana.getEmail()).authorities(() -> "ROLE_STUDENT", () -> "STATUS_ACTIVE"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"optionId\":" + option(item, true) + "}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.correct").value(true))
                .andExpect(jsonPath("$.correctStreak").value(1))
                .andExpect(jsonPath("$.learned").value(false));
    }

    @Test
    void anOpenProblemGoesInBelowFullMarksOnly() {
        Quiz quiz = test(1);
        QuizItem partial = problem(quiz, 1);
        QuizItem full = problem(quiz, 2);
        StartedAttemptDto attempt = attemptService.startAttempt(quiz.getId(), ana.getEmail(), AttemptMode.TEST);
        attemptService.submit(attempt.attemptId(), ana.getEmail());
        grading.gradeOpenResponse(attempt.attemptId(), partial.getId(), 3, "Lipsește verificarea");
        grading.gradeOpenResponse(attempt.attemptId(), full.getId(), 5, null);
        grading.finalizeGrading(attempt.attemptId());

        List<MistakeDto> entries = entries(all());
        assertThat(entries).extracting(MistakeDto::itemId).containsExactly(partial.getId());
        assertThat(entries.get(0).awardedPoints()).isEqualTo(3);
        assertThat(entries.get(0).teacherComment()).isEqualTo("Lipsește verificarea");

        grading.reopenGrading(attempt.attemptId());
        assertThat(entries(all()).get(0).awardedPoints()).as("hidden until the new grade").isNull();
    }

    @Test
    void anOpenRetryIsSelfGradedAndOnlyCorrectCounts() throws Exception {
        Quiz quiz = test(1);
        QuizItem item = problem(quiz, 1);
        StartedAttemptDto attempt = attemptService.startAttempt(quiz.getId(), ana.getEmail(), AttemptMode.TEST);
        attemptService.submit(attempt.attemptId(), ana.getEmail());
        grading.gradeOpenResponse(attempt.attemptId(), item.getId(), 1, null);
        grading.finalizeGrading(attempt.attemptId());
        Long id = entries(all()).get(0).id();

        mockMvc.perform(post("/api/student/mistakes/" + id + "/retry").with(csrf())
                        .with(user(ana.getEmail()).authorities(() -> "ROLE_STUDENT", () -> "STATUS_ACTIVE")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.solution").value("Baremul problemei"));
        mockMvc.perform(post("/api/student/mistakes/" + id + "/answer").with(csrf())
                        .with(user(ana.getEmail()).authorities(() -> "ROLE_STUDENT", () -> "STATUS_ACTIVE"))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"selfGrade\":\"PARTIAL\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.correct").value(false))
                .andExpect(jsonPath("$.correctStreak").value(0));
    }

    @Test
    void theStudentWritesANoteOnTheirOwnMistakeOnly() throws Exception {
        Quiz quiz = test(1);
        QuizItem item = grila(quiz, 1);
        handIn(quiz, item, false);
        Long id = entries(all()).get(0).id();
        User other = userRepository.save(new User("ion." + System.nanoTime() + "@scoala.ro", "Ion", Role.STUDENT));

        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                        .put("/api/student/mistakes/" + id + "/note").with(csrf())
                        .with(user(other.getEmail()).authorities(() -> "ROLE_STUDENT", () -> "STATUS_ACTIVE"))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"note\":\"x\"}"))
                .andExpect(status().isNotFound());
        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                        .put("/api/student/mistakes/" + id + "/note").with(csrf())
                        .with(user(ana.getEmail()).authorities(() -> "ROLE_STUDENT", () -> "STATUS_ACTIVE"))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"note\":\"am uitat semnul\"}"))
                .andExpect(status().isOk());
        assertThat(entries(all()).get(0).studentNote()).isEqualTo("am uitat semnul");
    }

    @Test
    void theParentSeesCountsOfTheirOwnChildOnlyNeverAnswers() throws Exception {
        Quiz quiz = test(1);
        QuizItem item = grila(quiz, 1);
        handIn(quiz, item, false);
        User parent = userRepository.save(new User("p." + System.nanoTime() + "@x.ro", "Părinte", Role.PARENT));
        User stranger = userRepository.save(new User("s." + System.nanoTime() + "@x.ro", "Străin", Role.PARENT));
        ana.linkParent(parent);
        userRepository.save(ana);

        mockMvc.perform(get("/api/parent/children/" + ana.getId() + "/mistakes/summary")
                        .with(user(parent.getEmail()).authorities(() -> "ROLE_PARENT", () -> "STATUS_ACTIVE")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.open").value(1))
                .andExpect(jsonPath("$.chapters[0].open").value(1))
                .andExpect(jsonPath("$.chapters[0].entries").doesNotExist());
        mockMvc.perform(get("/api/parent/children/" + ana.getId() + "/mistakes/summary")
                        .with(user(stranger.getEmail()).authorities(() -> "ROLE_PARENT", () -> "STATUS_ACTIVE")))
                .andExpect(status().is4xxClientError());
    }

    @Test
    void theParentSummaryCountsTheSameAsTheTeachersNotebook() {
        Quiz quiz = test(1);
        List<QuizItem> items = List.of(grila(quiz, 1), grila(quiz, 2), grila(quiz, 3), grila(quiz, 4));
        StartedAttemptDto attempt = attemptService.startAttempt(quiz.getId(), ana.getEmail(), AttemptMode.TEST);
        for (QuizItem item : items) {
            attemptService.saveResponse(attempt.attemptId(), item.getId(), option(item, false), ana.getEmail());
        }
        attemptService.submit(attempt.attemptId(), ana.getEmail());
        jdbc.update("UPDATE mistake_entries SET learned_at = now() WHERE student_id = :s AND item_id = :i",
                new MapSqlParameterSource("s", ana.getId()).addValue("i", items.get(1).getId()));
        jdbc.update("UPDATE quiz_items SET deleted_at = now() WHERE id = :i",
                new MapSqlParameterSource("i", items.get(3).getId()));

        NotebookDto teacher = notebook.notebookForTeacher(ana.getId());
        SummaryDto parent = notebook.summary(ana.getId());

        assertThat(parent.open()).isEqualTo(teacher.open()).isEqualTo(2);
        assertThat(parent.learned()).isEqualTo(teacher.learned()).isEqualTo(1);
        assertThat(parent.chapters()).containsExactlyElementsOf(teacher.chapters().stream()
                .map(c -> new ChapterCountDto(c.code(), c.title(), c.open(), c.learned())).toList());
    }

    @Test
    void aStudentCannotReachTheTeacherView() throws Exception {
        mockMvc.perform(get("/api/admin/students/" + ana.getId() + "/mistakes")
                        .with(user(ana.getEmail()).authorities(() -> "ROLE_STUDENT", () -> "STATUS_ACTIVE")))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/admin/students/" + ana.getId() + "/mistakes")
                        .with(user("admin@x.ro").authorities(() -> "ROLE_ADMIN", () -> "STATUS_ACTIVE")))
                .andExpect(status().isOk());
    }
}
