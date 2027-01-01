package ro.mathlms.live;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.content.Enrollment;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.content.SchoolClass;
import ro.mathlms.content.SchoolClassRepository;
import ro.mathlms.quiz.AttemptMode;
import ro.mathlms.quiz.ItemResponseRepository;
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

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 7.1 on real Postgres + Redis over HTTP: a live session only the class's students may join (and a code nobody can
 * guess by trying), one answer per question accepted only while the question is open, the right answer never sent
 * before the reveal, and at the end a practice attempt per participant with their answers.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(properties = {"app.quiz.expiry-job.initial-delay-ms=3600000", "app.quiz.expiry-job.interval-ms=3600000",
        "rate.limit.enabled=true", "app.live.tick-initial-delay-ms=3600000"})
@AutoConfigureMockMvc
class LiveSessionIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private UserRepository userRepository;
    @Autowired private SchoolClassRepository classRepository;
    @Autowired private EnrollmentRepository enrollmentRepository;
    @Autowired private QuizRepository quizRepository;
    @Autowired private QuizItemRepository itemRepository;
    @Autowired private QuizOptionRepository optionRepository;
    @Autowired private QuizAttemptRepository attemptRepository;
    @Autowired private ItemResponseRepository responseRepository;
    @Autowired private StringRedisTemplate redis;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private LiveSessionService liveService;
    @MockitoSpyBean private LiveEvents events;

    private String stamp;
    private User prof;
    private User bogdan;
    private User ana;
    private User ion;
    private User dan;
    private User eve;  // another class
    private SchoolClass schoolClass;
    private Quiz quiz;
    private QuizItem choice;
    private QuizOption wrong;
    private QuizOption right;
    private QuizItem number;

    @BeforeEach
    void setUp() {
        stamp = String.valueOf(System.nanoTime());
        prof = active("prof", Role.TEACHER);
        bogdan = active("bogdan", Role.TEACHER);
        ana = active("ana", Role.STUDENT);
        ion = active("ion", Role.STUDENT);
        dan = active("dan", Role.STUDENT);
        eve = active("eve", Role.STUDENT);
        schoolClass = new SchoolClass("Clasa l" + stamp, null);
        schoolClass.assignTeacher(prof.getId());
        schoolClass = classRepository.save(schoolClass);
        SchoolClass other = new SchoolClass("Alta l" + stamp, null);
        other.assignTeacher(bogdan.getId());
        other = classRepository.save(other);
        for (User student : List.of(ana, ion, dan)) {
            enrollmentRepository.save(new Enrollment(student, schoolClass));
        }
        enrollmentRepository.save(new Enrollment(eve, other));

        quiz = new Quiz("Live " + stamp, null);
        quiz.assignToClass(schoolClass);
        quiz.ownedBy(prof.getId());
        quiz = quizRepository.save(quiz);
        choice = itemRepository.save(new QuizItem(quiz, 0, QuizItemType.SINGLE_CHOICE, "Cât face $2+2$?", 2, null));
        wrong = optionRepository.save(new QuizOption(choice, 0, "3", false));
        right = optionRepository.save(new QuizOption(choice, 1, "4", true));
        number = new QuizItem(quiz, 1, QuizItemType.NUMERIC, "Jumătate din 1 este?", 3, null);
        number.expectNumber("1/2");
        number = itemRepository.save(number);
        // an open problem cannot be answered on a phone in a few seconds: it is left out of the session
        itemRepository.save(new QuizItem(quiz, 2, QuizItemType.OPEN, "Demonstrează.", 5, null));
    }

    private User active(String who, Role role) {
        User user = User.registerLocal(who + "." + stamp + "@scoala.ro", "Nume " + who, "HASH", role);
        user.verifyEmail();
        user.approve(role);
        return userRepository.save(user);
    }

    private static RequestPostProcessor as(User account, String role) {
        return user(account.getEmail()).authorities(new SimpleGrantedAuthority("ROLE_" + role),
                new SimpleGrantedAuthority("STATUS_ACTIVE"));
    }

    private ResultActions postJson(String url, Object body, User who, String role) throws Exception {
        return mockMvc.perform(post(url).with(as(who, role)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsString(body)));
    }

    private ResultActions teacher(String action, long sessionId) throws Exception {
        return mockMvc.perform(post("/api/admin/live/" + sessionId + "/" + action).with(as(prof, "TEACHER")).with(csrf()));
    }

    private JsonNode json(ResultActions result) throws Exception {
        return objectMapper.readTree(result.andReturn().getResponse().getContentAsString());
    }

    private JsonNode start() throws Exception {
        return json(postJson("/api/admin/live", Map.of("quizId", quiz.getId(), "classId", schoolClass.getId()), prof,
                "TEACHER").andExpect(status().isCreated()));
    }

    private void join(User student, String code) throws Exception {
        postJson("/api/live/join", Map.of("code", code), student, "STUDENT").andExpect(status().isOk());
    }

    private ResultActions answer(User student, long sessionId, long itemId, Long optionId, String value) throws Exception {
        java.util.Map<String, Object> body = new java.util.HashMap<>();
        body.put("itemId", itemId);
        body.put("optionId", optionId);
        body.put("value", value);
        return postJson("/api/live/" + sessionId + "/answer", body, student, "STUDENT");
    }

    private JsonNode state(User student, long sessionId) throws Exception {
        return json(mockMvc.perform(get("/api/live/" + sessionId + "/state").with(as(student, "STUDENT")))
                .andExpect(status().isOk()));
    }

    /** The projector reads the state as soon as it hears an event: told before the save, it kept „0/2 au răspuns”. */
    @Test
    void anAnswerIsAnnouncedOnlyOnceOthersCanReadIt() throws Exception {
        JsonNode started = start();
        long id = started.get("sessionId").asLong();
        join(ana, started.get("code").asString());
        join(ion, started.get("code").asString());
        teacher("next", id).andExpect(status().isOk());

        Map<String, Integer> readable = new ConcurrentHashMap<>();
        doAnswer(call -> {
            // from another thread, so on another connection: what the projector's own request would find
            readable.put(call.getArgument(1), CompletableFuture.supplyAsync(() -> jdbc.queryForObject(
                    "select count(*) from live_answers where session_id = ?", Integer.class, id)).get());
            return call.callRealMethod();
        }).when(events).publish(eq(id), anyString(), any(), anyBoolean());

        answer(ana, id, choice.getId(), right.getId(), null).andExpect(status().isOk());
        assertThat(readable).containsExactlyInAnyOrderEntriesOf(Map.of("count", 1));
        answer(ion, id, choice.getId(), wrong.getId(), null).andExpect(status().isOk()); // the last one: the results go up
        assertThat(readable).containsExactlyInAnyOrderEntriesOf(Map.of("count", 2, "phase", 2));
    }

    @Test
    void onlyTheClassTeacherStartsAndOnlyTheClassStudentsJoin() throws Exception {
        postJson("/api/admin/live", Map.of("quizId", quiz.getId(), "classId", schoolClass.getId()), bogdan, "TEACHER")
                .andExpect(status().isNotFound());
        JsonNode started = start();
        String code = started.get("code").asString();
        assertThat(code).matches("[0-9]{6}");
        long id = started.get("sessionId").asLong();

        postJson("/api/live/join", Map.of("code", code), eve, "STUDENT").andExpect(status().isNotFound());
        JsonNode joined = json(postJson("/api/live/join", Map.of("code", code), ana, "STUDENT").andExpect(status().isOk()));
        assertThat(joined.get("sessionId").asLong()).isEqualTo(id);

        // a student who did not join, and the other teacher, see nothing of it
        mockMvc.perform(get("/api/live/" + id + "/state").with(as(eve, "STUDENT"))).andExpect(status().isNotFound());
        mockMvc.perform(get("/api/live/" + id + "/events").with(as(eve, "STUDENT"))).andExpect(status().isNotFound());
        mockMvc.perform(get("/api/admin/live/" + id + "/state").with(as(bogdan, "TEACHER"))).andExpect(status().isNotFound());
        mockMvc.perform(post("/api/admin/live/" + id + "/next").with(as(bogdan, "TEACHER")).with(csrf()))
                .andExpect(status().isNotFound());

        // the joined student's event stream opens
        mockMvc.perform(get("/api/live/" + id + "/events").with(as(ana, "STUDENT"))).andExpect(request().asyncStarted());
        JsonNode lobby = json(mockMvc.perform(get("/api/admin/live/" + id + "/state").with(as(prof, "TEACHER")))
                .andExpect(status().isOk()));
        assertThat(lobby.get("phase").asString()).isEqualTo("LOBBY");
        assertThat(lobby.get("joined").toString()).contains("Nume Ana");
        assertThat(lobby.get("total").asInt()).isEqualTo(2);
    }

    /** „Nu am înțeles”: the teacher sees who, until the next question; „Mai discutăm” keeps them. */
    @Test
    void whoDidNotUnderstandIsSeenByTheTeacherUntilTheNextQuestion() throws Exception {
        JsonNode started = start();
        long id = started.get("sessionId").asLong();
        join(ana, started.get("code").asString());
        join(ion, started.get("code").asString());
        help(ana, id, true).andExpect(status().isConflict()); // nothing on screen yet
        teacher("next", id).andExpect(status().isOk());

        help(dan, id, true).andExpect(status().isNotFound()); // in the class, but not in the session
        help(ana, id, true).andExpect(status().isNoContent());
        help(ana, id, true).andExpect(status().isNoContent());
        help(ion, id, true).andExpect(status().isNoContent());
        help(ion, id, false).andExpect(status().isNoContent());
        verify(events, times(3)).publish(eq(id), eq("help"), any(), eq(true)); // the second press changed nothing
        assertThat(helpNames(id)).containsExactly("Nume Ana");
        assertThat(state(ana, id).get("needsHelp").asBoolean()).isTrue();
        assertThat(state(ion, id).get("needsHelp").asBoolean()).isFalse();

        teacher("reveal", id).andExpect(status().isOk());
        help(ion, id, true).andExpect(status().isNoContent()); // with the results up too
        teacher("reopen", id).andExpect(status().isOk());
        assertThat(helpNames(id)).containsExactly("Nume Ana", "Nume Ion");
        teacher("reveal", id).andExpect(status().isOk());
        teacher("next", id).andExpect(status().isOk());
        assertThat(helpNames(id)).isEmpty();

        help(ana, id, true).andExpect(status().isNoContent());
        teacher("end", id).andExpect(status().isOk());
        assertThat(redis.hasKey("live:" + id + ":help")).isFalse();
        assertThat(helpNames(id)).isEmpty();
    }

    private ResultActions help(User student, long sessionId, boolean on) throws Exception {
        return postJson("/api/live/" + sessionId + "/help", Map.of("on", on), student, "STUDENT");
    }

    private List<String> helpNames(long sessionId) throws Exception {
        List<String> names = new java.util.ArrayList<>();
        json(mockMvc.perform(get("/api/admin/live/" + sessionId + "/state").with(as(prof, "TEACHER"))).andExpect(status().isOk()))
                .get("helpNames").forEach(n -> names.add(n.asString()));
        return names;
    }

    @Test
    void guessingCodesIsCutOffAfterTen() throws Exception {
        for (int i = 0; i < 10; i++) {
            postJson("/api/live/join", Map.of("code", "00000" + i), ion, "STUDENT").andExpect(status().isNotFound());
        }
        postJson("/api/live/join", Map.of("code", "000010"), ion, "STUDENT").andExpect(status().isTooManyRequests());
    }

    @Test
    void oneAnswerPerQuestionOnlyWhileItIsOpenAndTheKeyComesWithTheReveal() throws Exception {
        JsonNode started = start();
        long id = started.get("sessionId").asLong();
        String code = started.get("code").asString();
        join(ana, code);
        join(ion, code);

        answer(ana, id, choice.getId(), right.getId(), null).andExpect(status().isConflict()); // still in the lobby
        teacher("next", id).andExpect(status().isOk());

        JsonNode asked = state(ana, id);
        assertThat(asked.get("phase").asString()).isEqualTo("QUESTION");
        assertThat(asked.get("question").get("statement").asString()).isEqualTo("Cât face $2+2$?");
        assertThat(asked.get("question").get("options")).hasSize(2);
        // nothing in what a student receives says which option is right
        assertThat(asked.toString()).doesNotContain("correct").doesNotContain("\"4\",\"right\"");
        asked.get("question").get("options").forEach(o -> assertThat(o.has("correct")).isFalse());

        answer(ana, id, number.getId(), null, "1/2").andExpect(status().isConflict()); // not the current question
        answer(dan, id, choice.getId(), right.getId(), null).andExpect(status().isNotFound()); // did not join
        join(dan, code); // joined, but never answers: the results wait for the teacher
        assertThat(json(answer(ana, id, choice.getId(), right.getId(), null).andExpect(status().isOk()))
                .get("accepted").asBoolean()).isTrue();
        assertThat(json(answer(ana, id, choice.getId(), wrong.getId(), null).andExpect(status().isOk()))
                .get("accepted").asBoolean()).isFalse(); // the first answer stays
        answer(ion, id, choice.getId(), wrong.getId(), null).andExpect(status().isOk());

        JsonNode counting = json(mockMvc.perform(get("/api/admin/live/" + id + "/state").with(as(prof, "TEACHER")))
                .andExpect(status().isOk()));
        assertThat(counting.get("answered").asInt()).isEqualTo(2);
        assertThat(counting.has("reveal") && !counting.get("reveal").isNull()).isFalse();

        teacher("reveal", id).andExpect(status().isOk());
        answer(ion, id, choice.getId(), right.getId(), null).andExpect(status().isConflict()); // closed
        JsonNode revealed = state(ana, id);
        assertThat(revealed.get("correctOptionId").asLong()).isEqualTo(right.getId());
        assertThat(revealed.get("myAnswer").get("correct").asBoolean()).isTrue();
        JsonNode teacherReveal = json(mockMvc.perform(get("/api/admin/live/" + id + "/state").with(as(prof, "TEACHER")))
                .andExpect(status().isOk())).get("reveal");
        assertThat(teacherReveal.get("correct").asInt()).isEqualTo(1);
        assertThat(teacherReveal.get("options").toString()).contains("\"count\":1");

        // "Mai discutăm": the question opens again, the answers given stay
        teacher("reopen", id).andExpect(status().isOk());
        assertThat(json(answer(ion, id, choice.getId(), right.getId(), null).andExpect(status().isOk()))
                .get("accepted").asBoolean()).isFalse();

        // past the deadline: refused
        teacher("next", id).andExpect(status().isOk());
        redis.opsForHash().put("live:" + id, "deadline", String.valueOf(System.currentTimeMillis() - 5_000));
        answer(ana, id, number.getId(), null, "1/2").andExpect(status().isConflict());
    }

    @Test
    void wrongNumbersAreGroupedByValueWhateverTheWriting() throws Exception {
        JsonNode started = start();
        long id = started.get("sessionId").asLong();
        String code = started.get("code").asString();
        for (User student : List.of(ana, ion, dan)) {
            join(student, code);
        }
        teacher("next", id).andExpect(status().isOk());
        teacher("next", id).andExpect(status().isOk()); // the number question
        answer(ana, id, number.getId(), null, "0,75").andExpect(status().isOk());
        answer(ion, id, number.getId(), null, "3/4").andExpect(status().isOk());
        answer(dan, id, number.getId(), null, "0.75").andExpect(status().isOk());
        teacher("reveal", id).andExpect(status().isConflict()); // everyone answered: already shown by itself

        JsonNode reveal = json(mockMvc.perform(get("/api/admin/live/" + id + "/state").with(as(prof, "TEACHER")))
                .andExpect(status().isOk())).get("reveal");
        assertThat(reveal.get("correctValue").asString()).isEqualTo("1/2");
        assertThat(reveal.get("wrongValues")).hasSize(1);
        assertThat(reveal.get("wrongValues").get(0).get("count").asInt()).isEqualTo(3);
        teacher("next", id).andExpect(status().isConflict()); // no question left: end it
    }

    @Test
    void atTheEndEachParticipantHasAPracticeAttemptWithTheirAnswersMarked() throws Exception {
        JsonNode started = start();
        long id = started.get("sessionId").asLong();
        String code = started.get("code").asString();
        join(ana, code);
        join(ion, code);
        teacher("next", id).andExpect(status().isOk());
        answer(ana, id, choice.getId(), right.getId(), null).andExpect(status().isOk());
        answer(ion, id, choice.getId(), wrong.getId(), null).andExpect(status().isOk());
        teacher("next", id).andExpect(status().isOk()); // both answered: the results were shown by themselves
        answer(ana, id, number.getId(), null, "0,5").andExpect(status().isOk());
        teacher("end", id).andExpect(status().isOk());

        List<QuizAttempt> anas = attemptRepository.findByStudentIdOrderByStartedAtDesc(ana.getId());
        assertThat(anas).hasSize(1);
        QuizAttempt attempt = anas.getFirst();
        assertThat(attempt.getMode()).isEqualTo(AttemptMode.PRACTICE);
        assertThat(attempt.getStatus()).isEqualTo(QuizAttemptStatus.GRADED);
        assertThat(jdbc.queryForObject("select live_session_id from quiz_attempts where id = ?", Long.class,
                attempt.getId())).isEqualTo(id);
        assertThat(responseRepository.findByAttemptId(attempt.getId()))
                .extracting(r -> r.getAwardedPoints()).containsExactlyInAnyOrder(2, 3); // both right: full points
        QuizAttempt ions = attemptRepository.findByStudentIdOrderByStartedAtDesc(ion.getId()).getFirst();
        assertThat(responseRepository.findByAttemptId(ions.getId()))
                .singleElement().satisfies(r -> assertThat(r.getAwardedPoints()).isZero());

        JsonNode report = json(mockMvc.perform(get("/api/admin/live/" + id + "/report").with(as(prof, "TEACHER")))
                .andExpect(status().isOk()));
        assertThat(report.get("questions").get(0).get("correct").asInt()).isEqualTo(1);
        assertThat(report.get("questions").get(0).get("answered").asInt()).isEqualTo(2);
        assertThat(report.get("students").toString()).contains("Nume Ana").contains("Nume Ion");

        // ended: nobody joins or answers any more, and the teacher cannot move it on
        postJson("/api/live/join", Map.of("code", code), dan, "STUDENT").andExpect(status().isNotFound());
        teacher("next", id).andExpect(status().isConflict());
    }

    /** The laptop closed when the bell rang: before 2026-12-23 the class's answers never got into anyone's history. */
    @Test
    void aSessionNobodyEndedEndsByItselfOnTheDayOfTheLesson() throws Exception {
        JsonNode started = start();
        long id = started.get("sessionId").asLong();
        String code = started.get("code").asString();
        join(ana, code);
        teacher("next", id).andExpect(status().isOk());
        answer(ana, id, choice.getId(), right.getId(), null).andExpect(status().isOk());

        liveService.closeForgotten(); // the lesson is still on
        assertThat(attemptRepository.findByStudentIdOrderByStartedAtDesc(ana.getId())).isEmpty();

        jdbc.update("update live_sessions set started_at = started_at - interval '3 days' where id = ?", id);
        jdbc.update("update live_answers set answered_at = answered_at - interval '3 days' where session_id = ?", id);
        redis.delete(List.of("live:" + id, "live:" + id + ":joined", "live:code:" + code)); // gone long ago
        liveService.closeForgotten();

        QuizAttempt attempt = attemptRepository.findByStudentIdOrderByStartedAtDesc(ana.getId()).getFirst();
        assertThat(attempt.getMode()).isEqualTo(AttemptMode.PRACTICE);
        assertThat(attempt.getStatus()).isEqualTo(QuizAttemptStatus.GRADED);
        assertThat(attempt.getSubmittedAt()).isBefore(Instant.now().minus(Duration.ofDays(2))); // not today's practice
        assertThat(responseRepository.findByAttemptId(attempt.getId()))
                .singleElement().satisfies(r -> assertThat(r.getAwardedPoints()).isEqualTo(2));
        teacher("end", id).andExpect(status().isConflict());

        liveService.closeForgotten(); // once is enough
        assertThat(attemptRepository.findByStudentIdOrderByStartedAtDesc(ana.getId())).hasSize(1);
    }

    @Test
    void theTeacherFindsTheirRunningSessionAgainUntilItEnds() throws Exception {
        assertThat(running(prof)).isEmpty();
        long id = start().get("sessionId").asLong();

        JsonNode mine = running(prof);
        assertThat(mine).hasSize(1);
        assertThat(mine.get(0).get("sessionId").asLong()).isEqualTo(id);
        assertThat(mine.get(0).get("quizTitle").asString()).isEqualTo("Live " + stamp);
        assertThat(mine.get(0).get("className").asString()).isEqualTo("Clasa l" + stamp);
        assertThat(running(bogdan)).isEmpty(); // another teacher's
        mockMvc.perform(get("/api/admin/live").with(as(ana, "STUDENT"))).andExpect(status().isForbidden());

        teacher("end", id).andExpect(status().isOk());
        assertThat(running(prof)).isEmpty();
    }

    private JsonNode running(User teacher) throws Exception {
        return json(mockMvc.perform(get("/api/admin/live").with(as(teacher, "TEACHER"))).andExpect(status().isOk()));
    }

    @Test
    void aDoubleTapOnEndEndsOnceAndWritesOneAttemptPerStudent() throws Exception {
        JsonNode started = start();
        long id = started.get("sessionId").asLong();
        join(ana, started.get("code").asString());
        teacher("next", id).andExpect(status().isOk());
        answer(ana, id, choice.getId(), right.getId(), null).andExpect(status().isOk());

        // both at once: one ends the session, the other waits on its row and finds it ended
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Callable<Integer> end = () -> teacher("end", id).andReturn().getResponse().getStatus();
            List<Future<Integer>> taps = pool.invokeAll(List.of(end, end));
            List<Integer> statuses = new ArrayList<>();
            for (Future<Integer> tap : taps) {
                statuses.add(tap.get());
            }
            assertThat(statuses).containsExactlyInAnyOrder(200, 409);
        } finally {
            pool.shutdown();
        }
        teacher("end", id).andExpect(status().isConflict());
        assertThat(jdbc.queryForObject("select count(*) from quiz_attempts where live_session_id = ? and student_id = ?",
                Integer.class, id, ana.getId())).isEqualTo(1);
    }

    @Test
    void aQuestionOpenedAgainRunsItsCountdownThoughEveryoneHasAnswered() throws Exception {
        JsonNode started = start();
        long id = started.get("sessionId").asLong();
        String code = started.get("code").asString();
        join(ana, code);
        join(ion, code);
        teacher("next", id).andExpect(status().isOk());
        answer(ana, id, choice.getId(), right.getId(), null).andExpect(status().isOk());
        answer(ion, id, choice.getId(), wrong.getId(), null).andExpect(status().isOk()); // the results show
        assertThat(state(ana, id).get("phase").asString()).isEqualTo("REVEAL");

        // „Mai discutăm”: open while the class talks it over, though both have answered
        teacher("reopen", id).andExpect(status().isOk());
        liveService.tick();
        assertThat(state(ana, id).get("phase").asString()).isEqualTo("QUESTION");

        // its countdown still closes it
        redis.opsForHash().put("live:" + id, "deadline", String.valueOf(System.currentTimeMillis() - LiveSessionService.GRACE_MS - 1));
        liveService.tick();
        assertThat(state(ana, id).get("phase").asString()).isEqualTo("REVEAL");
    }

    @Test
    void aSessionThatFailsDoesNotHoldUpTheOthers() throws Exception {
        long broken = start().get("sessionId").asLong();
        JsonNode started = start();
        long id = started.get("sessionId").asLong();
        join(ana, started.get("code").asString());
        teacher("next", id).andExpect(status().isOk());
        redis.opsForHash().put("live:" + id, "deadline", String.valueOf(System.currentTimeMillis() - LiveSessionService.GRACE_MS - 1));
        redis.opsForHash().put("live:" + broken, "phase", "NU_EXISTA"); // ticked first: the older one
        try {
            liveService.tick();
            assertThat(state(ana, id).get("phase").asString()).isEqualTo("REVEAL");
        } finally {
            redis.delete("live:" + broken);
        }
    }

    @Test
    void theResultsShowWhenEveryoneAnsweredOrTimeIsUpAndTheNextQuestionFollowsByItself() throws Exception {
        JsonNode started = start();
        long id = started.get("sessionId").asLong();
        String code = started.get("code").asString();
        join(ana, code);
        join(ion, code);
        teacher("next", id).andExpect(status().isOk());

        // one of two answered: still open
        answer(ana, id, choice.getId(), right.getId(), null).andExpect(status().isOk());
        liveService.tick();
        assertThat(state(ana, id).get("phase").asString()).isEqualTo("QUESTION");

        // the second answer shows the results at once, with when the next question comes
        answer(ion, id, choice.getId(), wrong.getId(), null).andExpect(status().isOk());
        JsonNode revealed = state(ana, id);
        assertThat(revealed.get("phase").asString()).isEqualTo("REVEAL");
        assertThat(revealed.get("myAnswer").get("correct").asBoolean()).isTrue();
        long nextAt = revealed.get("nextAt").asLong();
        assertThat(nextAt).isBetween(System.currentTimeMillis(), System.currentTimeMillis() + LiveSessionService.AUTO_NEXT_MS);
        JsonNode projector = json(mockMvc.perform(get("/api/admin/live/" + id + "/state").with(as(prof, "TEACHER")))
                .andExpect(status().isOk()));
        assertThat(projector.get("nextAt").asLong()).isEqualTo(nextAt);

        // not yet time: it stays; past it: the next question
        liveService.tick();
        assertThat(state(ana, id).get("phase").asString()).isEqualTo("REVEAL");
        redis.opsForHash().put("live:" + id, "revealedAt", String.valueOf(System.currentTimeMillis() - LiveSessionService.AUTO_NEXT_MS - 1));
        liveService.tick();
        JsonNode second = state(ion, id);
        assertThat(second.get("phase").asString()).isEqualTo("QUESTION");
        assertThat(second.get("index").asInt()).isEqualTo(1);
        assertThat(second.has("nextAt")).isFalse();

        // nobody answers, the time runs out: the results show by themselves
        redis.opsForHash().put("live:" + id, "deadline", String.valueOf(System.currentTimeMillis() - LiveSessionService.GRACE_MS - 1));
        liveService.tick();
        JsonNode timeUp = state(ion, id);
        assertThat(timeUp.get("phase").asString()).isEqualTo("REVEAL");
        assertThat(timeUp.get("correctValue").asString()).isEqualTo("1/2");
        // the last question: nothing comes after it, the teacher ends the session
        assertThat(timeUp.has("nextAt")).isFalse();
        redis.opsForHash().put("live:" + id, "revealedAt", String.valueOf(System.currentTimeMillis() - LiveSessionService.AUTO_NEXT_MS - 1));
        liveService.tick();
        assertThat(state(ion, id).get("phase").asString()).isEqualTo("REVEAL");
    }
}
