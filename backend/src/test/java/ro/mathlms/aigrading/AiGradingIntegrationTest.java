package ro.mathlms.aigrading;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.quiz.ItemRequest;
import ro.mathlms.quiz.OptionRequest;
import ro.mathlms.quiz.PartDtos.PartRequest;
import ro.mathlms.quiz.Quiz;
import ro.mathlms.quiz.QuizAdminService;
import ro.mathlms.quiz.QuizSettings;
import ro.mathlms.quiz.QuizItemService;
import ro.mathlms.quiz.QuizAttemptService;
import ro.mathlms.quiz.QuizItem;
import ro.mathlms.quiz.QuizItemRepository;
import ro.mathlms.quiz.QuizItemType;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The AI's grade proposals on real Postgres, with the offline fake grader: handing in a paper queues one proposal per
 * photographed answer that has a barem, the worker step fills it in (per requirement), the grading screen reads it,
 * and the teacher can ask again - while the grade itself stays the teacher's.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class AiGradingIntegrationTest {

    private static final byte[] PNG = java.util.Base64.getDecoder().decode(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==");

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private UserRepository userRepository;
    @Autowired private AiGradingService service;
    @Autowired private AiGradeProposalRepository proposalRepository;
    @Autowired private QuizAdminService quizAdminService;
    @Autowired private QuizItemService itemService;
    @Autowired private QuizAttemptService attemptService;
    @Autowired private QuizItemRepository itemRepository;
    @Autowired private org.springframework.jdbc.core.JdbcTemplate jdbc;
    @Autowired private AiGradingProperties properties;

    private User teacher;
    private User student;
    private Quiz quiz;
    private QuizItem grila;
    private QuizItem withBarem;
    private QuizItem withoutBarem;

    @BeforeEach
    void setUp() {
        String stamp = String.valueOf(System.nanoTime());
        teacher = userRepository.save(new User("prof-" + stamp + "@scoala.ro", "Prof", Role.ADMIN));
        student = userRepository.save(new User("elev-" + stamp + "@scoala.ro", "Ana Ionescu", Role.STUDENT));
        while (service.processNext()) {
            // other tests' leftovers must not be read as ours
        }
        quiz = quizAdminService.createQuiz(new QuizSettings("Simulare EN " + stamp, null, null, null, false, null, null));
        itemService.addItem(quiz.getId(), new ItemRequest(QuizItemType.SINGLE_CHOICE, 0, "Cât face 2+2?", 5, null,
                List.of(new OptionRequest(0, "4", true), new OptionRequest(1, "5", false)), null, null, "SUBIECTUL I"));
        itemService.addItem(quiz.getId(), new ItemRequest(QuizItemType.OPEN, 1, "Un teren dreptunghiular.", 0, null,
                null, null, null, "SUBIECTUL al III-lea", null,
                List.of(new PartRequest("Calculează perimetrul.", 2, "$P = 130$ m ... 2p"),
                        new PartRequest("Arată că aria e mai mare.", 3, "$A = 1000$ ... 2p\nConcluzia ... 1p"))));
        itemService.addItem(quiz.getId(), new ItemRequest(QuizItemType.OPEN, 2, "Fără barem.", 4, null, null,
                null, null, "SUBIECTUL al III-lea"));
        List<QuizItem> items = itemRepository.findByQuizIdOrderByPosition(quiz.getId());
        grila = items.get(0);
        withBarem = items.get(1);
        withoutBarem = items.get(2);
        quizAdminService.setPublished(quiz.getId(), true);
        service.setAutoProposals(quiz.getId(), true); // automatic proposals are off unless the teacher turns them on
    }

    private RequestPostProcessor asTeacher() {
        return user(teacher.getEmail()).roles("ADMIN");
    }

    private JsonNode json(ResultActions result) throws Exception {
        return objectMapper.readTree(result.andReturn().getResponse().getContentAsString());
    }

    /** The student photographs both open answers and hands in. */
    private long handIn() {
        long attemptId = attemptService.startAttempt(quiz.getId(), student.getEmail()).attemptId();
        for (QuizItem item : List.of(withBarem, withoutBarem)) {
            attemptService.uploadOpenPhoto(attemptId, item.getId(),
                    new MockMultipartFile("file", "rezolvare.png", "image/png", PNG), student.getEmail());
        }
        attemptService.submit(attemptId, student.getEmail());
        return attemptId;
    }

    @Test
    void handingInQueuesAProposalForEachPhotographedAnswerThatHasABarem() throws Exception {
        long attemptId = handIn();

        assertThat(proposalRepository.findByAttemptIdOrderByItemId(attemptId))
                .extracting(AiGradeProposal::getItemId).containsExactly(withBarem.getId()); // not the grilă, not the one without barem
        JsonNode queued = json(mockMvc.perform(get("/api/admin/quiz/attempts/" + attemptId + "/ai-proposals")
                .with(asTeacher())).andExpect(status().isOk()));
        assertThat(queued.get(0).get("status").asString()).isEqualTo("QUEUED");

        assertThat(service.processNext()).isTrue();

        JsonNode done = json(mockMvc.perform(get("/api/admin/quiz/attempts/" + attemptId + "/ai-proposals")
                .with(asTeacher())).andExpect(status().isOk())).get(0);
        assertThat(done.get("status").asString()).isEqualTo("DONE");
        assertThat(done.get("points").asInt()).isEqualTo(4); // the fake: a) 2/2, b) 2/3
        assertThat(done.get("parts").get(0).get("label").asString()).isEqualTo("a");
        assertThat(done.get("parts").get(1).get("points").asInt()).isEqualTo(2);
        assertThat(done.get("parts").get(1).get("partId").asLong()).isPositive();
        assertThat(done.get("confidence").asString()).isEqualTo("MEDIUM");
        // a proposal is not a grade
        JsonNode paper = json(mockMvc.perform(get("/api/admin/quiz/attempts/" + attemptId).with(asTeacher())));
        assertThat(paper.get("status").asString()).isEqualTo("SUBMITTED");
        assertThat(paper.get("items").get(1).get("awardedPoints").isNull()).isTrue();
    }

    @Test
    void aProposalCutShortByARestartFailsWithAReasonAndCanBeAskedAgain() throws Exception {
        long stuck = handIn();
        startedAgo(stuck, AiGradingService.STUCK_AFTER.minusMinutes(1));
        assertThat(service.recoverStuck()).as("a slow one is left alone").isZero();
        assertThat(proposal(stuck).get("status").asString()).isEqualTo("RUNNING");

        startedAgo(stuck, AiGradingService.STUCK_AFTER.plusMinutes(1));
        assertThat(service.recoverStuck()).isEqualTo(1);

        JsonNode failed = proposal(stuck);
        assertThat(failed.get("status").asString()).isEqualTo("FAILED");
        assertThat(failed.get("error").asString()).isEqualTo(AiGradingService.INTERRUPTED);
        assertThat(failed.get("points").isNull()).isTrue();

        mockMvc.perform(post("/api/admin/quiz/attempts/" + stuck + "/responses/" + withBarem.getId() + "/ai-proposal")
                .with(asTeacher()).with(csrf())).andExpect(status().isOk());
        assertThat(service.processNext()).isTrue();
        JsonNode done = proposal(stuck);
        assertThat(done.get("status").asString()).isEqualTo("DONE");
        assertThat(done.get("points").asInt()).isEqualTo(4);
        assertThat(done.get("error").isNull()).isTrue();
    }

    private JsonNode proposal(long attemptId) throws Exception {
        return json(mockMvc.perform(get("/api/admin/quiz/attempts/" + attemptId + "/ai-proposals").with(asTeacher()))
                .andExpect(status().isOk())).get(0);
    }

    /** The proposal as the app leaves it when it stops in the middle: taken by a worker {@code ago}, never finished. */
    private void startedAgo(long attemptId, java.time.Duration ago) {
        AiGradeProposal p = proposalRepository.findByAttemptIdOrderByItemId(attemptId).getFirst();
        if (p.getStatus() == AiProposalStatus.QUEUED) {
            p.start(java.time.Instant.now().minus(ago));
        } else {
            org.springframework.test.util.ReflectionTestUtils.setField(p, "startedAt", java.time.Instant.now().minus(ago));
        }
        proposalRepository.save(p);
    }

    @Test
    void theTeacherCanAskAgainButNotWhereThereIsNoBarem() throws Exception {
        long attemptId = handIn();
        service.processNext();

        JsonNode again = json(mockMvc.perform(post("/api/admin/quiz/attempts/" + attemptId + "/responses/"
                + withBarem.getId() + "/ai-proposal").with(asTeacher()).with(csrf())).andExpect(status().isOk()));
        assertThat(again.get("status").asString()).isEqualTo("QUEUED");
        assertThat(again.get("points").isNull()).isTrue();

        String refused = mockMvc.perform(post("/api/admin/quiz/attempts/" + attemptId + "/responses/"
                        + withoutBarem.getId() + "/ai-proposal").with(asTeacher()).with(csrf()))
                .andExpect(status().isBadRequest()).andReturn().getResponse().getContentAsString();
        assertThat(refused).contains("nu are barem");
        mockMvc.perform(post("/api/admin/quiz/attempts/" + attemptId + "/responses/" + grila.getId() + "/ai-proposal")
                .with(asTeacher()).with(csrf())).andExpect(status().isNotFound());
    }

    @Test
    void twoWorkersAtOnceTakeTheLastReadOfTheDayOnlyOnce() throws Exception {
        handIn();
        student = userRepository.save(new User("elev2-" + System.nanoTime() + "@scoala.ro", "Radu Pop", Role.STUDENT));
        handIn(); // two answers waiting
        java.time.LocalDate today = java.time.LocalDate.now(java.time.ZoneId.of("Europe/Bucharest"));
        Long before = jdbc.query("select used from ai_grading_daily_quota where quota_day = ?",
                rs -> rs.next() ? rs.getLong(1) : null, today);
        jdbc.update("insert into ai_grading_daily_quota (quota_day, used) values (?, ?)"
                + " on conflict (quota_day) do update set used = excluded.used", today, properties.dailyAnswerLimit() - 1);
        java.util.concurrent.ExecutorService pool = java.util.concurrent.Executors.newFixedThreadPool(2);
        try {
            java.util.concurrent.CountDownLatch go = new java.util.concurrent.CountDownLatch(1);
            java.util.concurrent.Callable<Boolean> worker = () -> {
                go.await();
                return service.processNext();
            };
            var first = pool.submit(worker);
            var second = pool.submit(worker);
            go.countDown();
            assertThat(List.of(first.get(), second.get())).containsExactlyInAnyOrder(true, false);
            assertThat(service.processNext()).isFalse(); // the other answer waits for tomorrow
        } finally {
            pool.shutdown();
            jdbc.update("update ai_grading_daily_quota set used = ? where quota_day = ?", before == null ? 0 : before, today);
            while (service.processNext()) {
                // leave nothing queued for the next test
            }
        }
    }

    @Test
    void everyReReadOfTheSameAnswerCountsTowardsTheDailyLimit() throws Exception {
        long attemptId = handIn();
        java.time.Instant dayStart = java.time.Instant.EPOCH;
        long runsBefore = proposalRepository.runsSince(dayStart);
        service.processNext();
        for (int again = 0; again < 2; again++) {
            mockMvc.perform(post("/api/admin/quiz/attempts/" + attemptId + "/responses/" + withBarem.getId() + "/ai-proposal")
                    .with(asTeacher()).with(csrf())).andExpect(status().isOk());
            assertThat(service.processNext()).isTrue();
        }

        // one proposal row, three reads: the limit sees three
        assertThat(proposalRepository.findByAttemptIdOrderByItemId(attemptId)).hasSize(1);
        assertThat(proposalRepository.runsSince(dayStart) - runsBefore).isEqualTo(3);
    }

    @Test
    void theQueueTakesTheSameQuestionsAnswersOneAfterAnother() {
        Quiz paper = quizAdminService.createQuiz(new QuizSettings("Subiectul III " + System.nanoTime(), null, null, null, false, null, null));
        for (int position = 0; position < 2; position++) {
            itemService.addItem(paper.getId(), new ItemRequest(QuizItemType.OPEN, position, "Problema " + position, 0,
                    null, null, null, null, "SUBIECTUL al III-lea", null,
                    List.of(new PartRequest("Calculează.", 2, "Rezultatul ... 2p"))));
        }
        List<QuizItem> problems = itemRepository.findByQuizIdOrderByPosition(paper.getId());
        quizAdminService.setPublished(paper.getId(), true);
        service.setAutoProposals(paper.getId(), true);
        // two students hand in one after the other: queued as (1, A) (1, B) (2, A) (2, B)
        long first = handIn(paper, problems, student);
        long second = handIn(paper, problems, userRepository.save(
                new User("elev2-" + System.nanoTime() + "@scoala.ro", "Ion Pop", Role.STUDENT)));
        long a = problems.get(0).getId();
        long b = problems.get(1).getId();

        List<String> order = new java.util.ArrayList<>();
        for (int i = 0; i < 4; i++) {
            assertThat(service.processNext()).isTrue();
            for (long attemptId : List.of(first, second)) {
                for (long itemId : List.of(a, b)) {
                    String key = (attemptId == first ? "1" : "2") + (itemId == a ? "A" : "B");
                    AiGradeProposal p = proposalRepository.findByAttemptIdAndItemId(attemptId, itemId).orElseThrow();
                    if (p.getStatus() != AiProposalStatus.QUEUED && !order.contains(key)) {
                        order.add(key);
                    }
                }
            }
        }

        assertThat(order).containsExactly("1A", "2A", "1B", "2B");
    }

    private long handIn(Quiz paper, List<QuizItem> problems, User who) {
        long attemptId = attemptService.startAttempt(paper.getId(), who.getEmail()).attemptId();
        for (QuizItem item : problems) {
            attemptService.uploadOpenPhoto(attemptId, item.getId(),
                    new MockMultipartFile("file", "rezolvare.png", "image/png", PNG), who.getEmail());
        }
        attemptService.submit(attemptId, who.getEmail());
        return attemptId;
    }

    @Test
    void anotherTeacherSeesNoProposals() throws Exception {
        long attemptId = handIn();
        User stranger = userRepository.save(new User("teach-" + System.nanoTime() + "@scoala.ro", "Alt", Role.TEACHER));

        mockMvc.perform(get("/api/admin/quiz/attempts/" + attemptId + "/ai-proposals")
                .with(user(stranger.getEmail()).roles("TEACHER"))).andExpect(status().isNotFound());
    }

    @Test
    void withAutomaticProposalsOffAHandInQueuesNothingUntilTheTeacherTurnsThemOn() throws Exception {
        service.setAutoProposals(quiz.getId(), false);
        long attemptId = handIn();
        assertThat(proposalRepository.findByAttemptIdOrderByItemId(attemptId)).isEmpty();
        JsonNode off = json(mockMvc.perform(get("/api/admin/quizzes/" + quiz.getId() + "/ai-proposals").with(asTeacher()))
                .andExpect(status().isOk()));
        assertThat(off.get("auto").asBoolean()).isFalse();

        JsonNode on = json(mockMvc.perform(put("/api/admin/quizzes/" + quiz.getId() + "/ai-proposals").with(asTeacher())
                .with(csrf()).contentType(org.springframework.http.MediaType.APPLICATION_JSON).content("{\"auto\": true}"))
                .andExpect(status().isOk()));

        // turning them on also asks for the papers already waiting for a grade
        assertThat(on.get("auto").asBoolean()).isTrue();
        assertThat(on.get("queued").asInt()).isEqualTo(1);
        assertThat(proposalRepository.findByAttemptIdOrderByItemId(attemptId))
                .extracting(AiGradeProposal::getItemId).containsExactly(withBarem.getId());
        // and doing it again queues nothing twice
        assertThat(service.setAutoProposals(quiz.getId(), true)).isZero();
    }
}
