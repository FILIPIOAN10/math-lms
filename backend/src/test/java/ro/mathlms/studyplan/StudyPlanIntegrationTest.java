package ro.mathlms.studyplan;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.content.Enrollment;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.content.SchoolClass;
import ro.mathlms.content.SchoolClassRepository;
import ro.mathlms.review.ChapterPracticeLog;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * „Ținta la EN" and the study plan on real Postgres over HTTP: the admin sets the exam date, the student picks a target
 * and gets a plan from their own answers, the teacher pins a chapter and sees the class, the parent only reads.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class StudyPlanIntegrationTest {

    private static final ZoneId ZONE = ZoneId.of("Europe/Bucharest");
    private static final RequestPostProcessor ADMIN =
            user("prof@scoala.ro").authorities(new SimpleGrantedAuthority("ROLE_ADMIN"), new SimpleGrantedAuthority("STATUS_ACTIVE"));

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private UserRepository userRepository;
    @Autowired private SchoolClassRepository schoolClassRepository;
    @Autowired private EnrollmentRepository enrollmentRepository;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private StudyPlanService studyPlanService;
    @Autowired private ChapterPracticeLog practiceLog;

    private User student;
    private User parent;
    private long classId;
    private LocalDate examDate;
    private final Map<String, Long> chapters = new HashMap<>();

    private static RequestPostProcessor as(User u) {
        return user(u.getEmail()).authorities(new SimpleGrantedAuthority("ROLE_" + u.getRole()),
                new SimpleGrantedAuthority("STATUS_ACTIVE"));
    }

    private JsonNode json(ResultActions result) throws Exception {
        return objectMapper.readTree(result.andReturn().getResponse().getContentAsString());
    }

    private ResultActions send(MockHttpServletRequestBuilder request, RequestPostProcessor who, Object body) throws Exception {
        return mockMvc.perform(request.with(who).with(csrf()).contentType("application/json")
                .content(objectMapper.writeValueAsString(body)));
    }

    private static Map<String, Object> examDateBody(LocalDate date) {
        Map<String, Object> body = new HashMap<>();
        body.put("examDate", date == null ? null : date.toString());
        return body;
    }

    @BeforeEach
    void setUp() throws Exception {
        String stamp = String.valueOf(System.nanoTime());
        // The database is shared with other test classes: a test of theirs open to every student would add its grile
        // to the practice counted here.
        jdbc.update("update quizzes set practice_allowed = false where practice_allowed");
        parent = userRepository.save(new User("parinte-" + stamp + "@scoala.ro", "Maria", Role.PARENT));
        User s = new User("elev-" + stamp + "@scoala.ro", "Ana", Role.STUDENT);
        s.verifyEmail();
        s.approve(Role.STUDENT); // an active account, as the daily job reads
        s.linkParent(parent);
        student = userRepository.save(s);
        SchoolClass clasa = schoolClassRepository.save(new SchoolClass("Clasa a 8-a " + stamp, null));
        classId = clasa.getId();
        enrollmentRepository.save(new Enrollment(student, clasa));
        for (JsonNode c : json(mockMvc.perform(get("/api/en-chapters").with(ADMIN)))) {
            chapters.put(c.get("code").asString(), c.get("id").asLong());
        }
        examDate = LocalDate.now(ZONE).plusDays(94);
        send(put("/api/admin/en-exam-date"), ADMIN, examDateBody(examDate)).andExpect(status().isOk());
    }

    /** A published test of 20 grile, each linked to a chapter; the student gets the ones in {@code right} right. */
    private void answerTwentyGrile(List<String> codes, List<String> right) throws Exception {
        long quizId = json(send(post("/api/admin/quizzes"), ADMIN,
                Map.of("title", "Exersare " + System.nanoTime(), "schoolClassId", classId))
                .andExpect(status().isCreated())).get("id").asLong();
        Map<Long, String> codeOfItem = new HashMap<>();
        for (int i = 0; i < 20; i++) {
            String code = codes.get(i % codes.size());
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("type", "SINGLE_CHOICE");
            item.put("position", i);
            item.put("points", 5);
            item.put("statement", "Întrebarea " + i);
            item.put("options", List.of(Map.of("position", 0, "text", "bun", "correct", true),
                    Map.of("position", 1, "text", "greșit", "correct", false)));
            item.put("enChapterId", chapters.get(code));
            long itemId = json(send(post("/api/admin/quizzes/" + quizId + "/items"), ADMIN, item)
                    .andExpect(status().isCreated())).get("id").asLong();
            codeOfItem.put(itemId, code);
        }
        send(post("/api/admin/quizzes/" + quizId + "/publish"), ADMIN, Map.of()).andExpect(status().isOk());

        JsonNode started = json(mockMvc.perform(post("/api/quiz/quizzes/" + quizId + "/attempts")
                .with(as(student)).with(csrf())).andExpect(status().isOk()));
        long attempt = started.get("attemptId").asLong();
        for (JsonNode item : started.get("quiz").get("items")) {
            String wanted = right.contains(codeOfItem.get(item.get("id").asLong())) ? "bun" : "greșit";
            for (JsonNode option : item.get("options")) {
                if (option.get("text").asString().equals(wanted)) {
                    send(put("/api/quiz/attempts/" + attempt + "/responses/" + item.get("id").asLong()), as(student),
                            Map.of("optionId", option.get("id").asLong())).andExpect(status().is2xxSuccessful());
                }
            }
        }
        mockMvc.perform(post("/api/quiz/attempts/" + attempt + "/submit").with(as(student)).with(csrf()))
                .andExpect(status().isOk());
    }

    private static List<Long> plannedChapters(JsonNode plan) {
        List<Long> ids = new ArrayList<>();
        for (JsonNode week : plan.get("weeks")) {
            for (JsonNode item : week.get("items")) {
                if (!item.get("chapterId").isNull() && !ids.contains(item.get("chapterId").asLong())) {
                    ids.add(item.get("chapterId").asLong());
                }
            }
        }
        return ids;
    }

    private Map<String, Object> lastJournalRow(String action) {
        return jdbc.queryForMap("select label, details, student_id from admin_audit_log where action = ? order by id desc limit 1",
                action);
    }

    // --- the exam date ---

    @Test
    void theAdminSetsTheExamDateOnceForEveryoneAndTheJournalSaysSo() throws Exception {
        JsonNode read = json(mockMvc.perform(get("/api/admin/en-exam-date").with(ADMIN)).andExpect(status().isOk()));
        assertThat(read.get("examDate").asString()).isEqualTo(examDate.toString());

        LocalDate later = examDate.plusDays(3);
        send(put("/api/admin/en-exam-date"), ADMIN, examDateBody(later)).andExpect(status().isOk());

        Map<String, Object> row = lastJournalRow("EN_EXAM_DATE_SET");
        assertThat(row.get("label")).isEqualTo("Data EN");
        assertThat((String) row.get("details")).endsWith(String.format("%02d.%02d.%d",
                later.getDayOfMonth(), later.getMonthValue(), later.getYear()));
        JsonNode plan = json(mockMvc.perform(get("/api/quiz/study-plan").with(as(student))).andExpect(status().isOk()));
        assertThat(plan.get("examDate").asString()).isEqualTo(later.toString());
        assertThat(plan.get("daysLeft").asInt()).isEqualTo(97);
    }

    @Test
    void anExamDateInThePastIsRefused() throws Exception {
        String message = send(put("/api/admin/en-exam-date"), ADMIN, examDateBody(LocalDate.now(ZONE).minusDays(1)))
                .andExpect(status().isBadRequest()).andReturn().getResponse().getContentAsString();
        assertThat(message).contains("trecut");
    }

    @Test
    void withoutAnExamDateThereIsNoPlan() throws Exception {
        send(put("/api/admin/en-exam-date"), ADMIN, examDateBody(null)).andExpect(status().isOk());

        JsonNode plan = json(mockMvc.perform(get("/api/quiz/study-plan").with(as(student))).andExpect(status().isOk()));
        assertThat(plan.get("mode").asString()).isEqualTo("NO_EXAM_DATE");
        assertThat(plan.get("weeks")).isEmpty();
    }

    // --- the student's target and plan ---

    @Test
    void aStudentWithoutATargetIsAskedForOne() throws Exception {
        JsonNode plan = json(mockMvc.perform(get("/api/quiz/study-plan").with(as(student))).andExpect(status().isOk()));

        assertThat(plan.get("mode").asString()).isEqualTo("NO_TARGET");
        assertThat(plan.get("target").isNull()).isTrue();
        assertThat(plan.get("daysLeft").asInt()).isEqualTo(94);
        JsonNode goal = json(mockMvc.perform(get("/api/quiz/en-goal").with(as(student))).andExpect(status().isOk()));
        assertThat(goal.get("target").isNull()).isTrue();
        assertThat(goal.get("daysLeft").asInt()).isEqualTo(94);
    }

    @Test
    void aTargetIsAGradeFromOneToTenWithAtMostTwoDecimals() throws Exception {
        for (String bad : List.of("10.5", "0.99", "8.555")) {
            String message = send(put("/api/quiz/en-goal"), as(student), Map.of("targetGrade", new java.math.BigDecimal(bad)))
                    .andExpect(status().isBadRequest()).andReturn().getResponse().getContentAsString();
            assertThat(message).contains("de la 1 la 10");
        }
    }

    @Test
    void beforeTwentyAnswersTheTargetIsKeptAndOnlyTheFirstWeekIsPlanned() throws Exception {
        JsonNode plan = json(send(put("/api/quiz/en-goal"), as(student), Map.of("targetGrade", 9))
                .andExpect(status().isOk()));

        assertThat(plan.get("mode").asString()).isEqualTo("NEEDS_ANSWERS");
        assertThat(plan.get("target").asDouble()).isEqualTo(9.0);
        assertThat(plan.get("weeks")).hasSize(1);
        assertThat(plan.get("history")).isEmpty(); // no estimate yet, nothing to draw
        assertThat(jdbc.queryForObject("select baseline_grade is null from student_en_goals where student_id = ?",
                Boolean.class, student.getId())).isTrue();
    }

    @Test
    void theStudentsPlanStartsWithTheChapterThatWouldRaiseTheirGradeMost() throws Exception {
        answerTwentyGrile(List.of("A1", "G5"), List.of("A1")); // A1 all right, G5 all wrong

        JsonNode plan = json(send(put("/api/quiz/en-goal"), as(student), Map.of("targetGrade", 10))
                .andExpect(status().isOk()));
        JsonNode prediction = json(mockMvc.perform(get("/api/quiz/en-prediction").with(as(student))));

        assertThat(plan.get("mode").asString()).isEqualTo("CATCH_UP");
        assertThat(plan.get("grade").asDouble()).isEqualTo(prediction.get("grade").asDouble());
        long top = prediction.get("topGains").get(0).get("chapterId").asLong();
        assertThat(plannedChapters(plan).getFirst()).isEqualTo(top);
        assertThat(plannedChapters(plan)).doesNotContain(chapters.get("A1")); // mastered: nothing to gain
        // Never met or all wrong: the lesson comes first.
        assertThat(plan.get("weeks").get(0).get("items").get(0).get("type").asString()).isEqualTo("LESSON");
        assertThat(plan.get("practiceQuestions").asInt()).isEqualTo(10);

        // Setting the target keeps today's estimate as the start of the line and of the chart.
        assertThat(plan.get("history")).hasSize(1);
        assertThat(plan.get("history").get(0).get("day").asString()).isEqualTo(LocalDate.now(ZONE).toString());
        assertThat(plan.get("history").get(0).get("grade").asDouble()).isEqualTo(prediction.get("grade").asDouble());
        assertThat(plan.get("behind").asBoolean()).isFalse(); // just set: two weeks of grace
        assertThat(jdbc.queryForObject("select baseline_grade from student_en_goals where student_id = ?",
                Double.class, student.getId())).isEqualTo(prediction.get("grade").asDouble());

        JsonNode goal = json(mockMvc.perform(get("/api/quiz/en-goal").with(as(student))));
        assertThat(goal.get("target").asDouble()).isEqualTo(10.0);
    }

    // --- the steps the student did ---

    /** type -> done for the plan's steps of one chapter. */
    private static Map<String, Boolean> stepsOf(JsonNode plan, long chapterId) {
        Map<String, Boolean> steps = new LinkedHashMap<>();
        for (JsonNode week : plan.get("weeks")) {
            for (JsonNode item : week.get("items")) {
                if (!item.get("chapterId").isNull() && item.get("chapterId").asLong() == chapterId) {
                    steps.put(item.get("type").asString(), item.get("done").asBoolean());
                }
            }
        }
        return steps;
    }

    private ResultActions markStep(Object chapterId, String step) throws Exception {
        return mockMvc.perform(put("/api/quiz/study-plan/steps/" + chapterId + "/" + step).with(as(student)).with(csrf()));
    }

    @Test
    void aStepTheStudentDidShowsAsDoneInTheirPlanForAWeek() throws Exception {
        answerTwentyGrile(List.of("A1", "G5"), List.of("A1"));
        JsonNode plan = json(send(put("/api/quiz/en-goal"), as(student), Map.of("targetGrade", 10))
                .andExpect(status().isOk()));
        long first = plannedChapters(plan).getFirst();
        assertThat(stepsOf(plan, first)).containsExactly(
                Map.entry("LESSON", false), Map.entry("PRACTICE", false), Map.entry("MINI_TEST", false));

        markStep(first, "LESSON").andExpect(status().isNoContent());
        assertThat(stepsOf(json(mockMvc.perform(get("/api/quiz/study-plan").with(as(student)))), first)).containsExactly(
                Map.entry("LESSON", true), Map.entry("PRACTICE", false), Map.entry("MINI_TEST", false));

        // The mini test passed covers the practice before it; marking it again only moves its time. It is passed on the
        // chapter's practice page, whose answers the server checked (audit L5).
        openForPractice(first, 1);
        practise(first, 0);
        markStep(first, "MINI_TEST").andExpect(status().isNoContent());
        markStep(first, "MINI_TEST").andExpect(status().isNoContent());
        assertThat(stepsOf(json(mockMvc.perform(get("/api/quiz/study-plan").with(as(student)))), first).values())
                .containsOnly(true);
        assertThat(jdbc.queryForObject("select count(*) from study_plan_steps where student_id = ?", Integer.class,
                student.getId())).isEqualTo(2);

        // The parent sees the same progress in the plan they read.
        assertThat(stepsOf(json(mockMvc.perform(get("/api/parent/children/" + student.getId() + "/study-plan")
                .with(as(parent)))), first).values()).containsOnly(true);

        // A week on, a chapter still in the plan is to be worked on again.
        jdbc.update("update study_plan_steps set done_at = now() - interval '8 days' where student_id = ?", student.getId());
        assertThat(stepsOf(json(mockMvc.perform(get("/api/quiz/study-plan").with(as(student)))), first).values())
                .containsOnly(false);
    }

    /** type -> available for the plan's steps of one chapter. */
    private static Map<String, Boolean> availableOf(JsonNode plan, long chapterId) {
        Map<String, Boolean> steps = new LinkedHashMap<>();
        for (JsonNode week : plan.get("weeks")) {
            for (JsonNode item : week.get("items")) {
                if (!item.get("chapterId").isNull() && item.get("chapterId").asLong() == chapterId) {
                    steps.put(item.get("type").asString(), item.get("available").asBoolean());
                }
            }
        }
        return steps;
    }

    /** A published test of the student's class, open for practice, with {@code grile} grile linked to the chapter. */
    private void openForPractice(long chapterId, int grile) throws Exception {
        long quizId = json(send(post("/api/admin/quizzes"), ADMIN,
                Map.of("title", "Exersare deschisă " + System.nanoTime(), "schoolClassId", classId))
                .andExpect(status().isCreated())).get("id").asLong();
        for (int i = 0; i < grile; i++) {
            send(post("/api/admin/quizzes/" + quizId + "/items"), ADMIN, Map.of(
                    "type", "SINGLE_CHOICE", "position", i, "points", 5, "statement", "Întrebarea de exersat " + i,
                    "options", List.of(Map.of("position", 0, "text", "bun", "correct", true),
                            Map.of("position", 1, "text", "greșit", "correct", false)),
                    "enChapterId", chapterId)).andExpect(status().isCreated());
        }
        jdbc.update("update quizzes set practice_allowed = true where id = ?", quizId);
        send(post("/api/admin/quizzes/" + quizId + "/publish"), ADMIN, Map.of()).andExpect(status().isOk());
    }

    /** One round of the chapter's practice page, every question answered: the first {@code wrong} of them wrong. */
    private void practise(long chapterId, int wrong) throws Exception {
        JsonNode round = json(mockMvc.perform(get("/api/quiz/en-chapters/" + chapterId + "/practice").with(as(student)))
                .andExpect(status().isOk()));
        int asked = 0;
        for (JsonNode question : round.get("questions")) {
            String wanted = asked++ < wrong ? "greșit" : "bun";
            for (JsonNode option : question.get("options")) {
                if (option.get("text").asString().equals(wanted)) {
                    send(post("/api/quiz/en-chapters/" + chapterId + "/practice/items/" + question.get("itemId").asLong()
                            + "/answer"), as(student), Map.of("optionId", option.get("id").asLong()))
                            .andExpect(status().isOk());
                }
            }
        }
    }

    /** Audit L5: the practice page counts its right answers in the browser, so a tick stands on the answers checked here. */
    @Test
    void aPracticeOrAMiniTestIsTickedOnlyOnTheAnswersCheckedOnThePracticePage() throws Exception {
        long chapter = chapters.get("A1");
        openForPractice(chapter, 5); // one round holds them all

        markStep(chapter, "PRACTICE").andExpect(status().isConflict());
        markStep(chapter, "MINI_TEST").andExpect(status().isConflict());

        practise(chapter, 2);
        markStep(chapter, "PRACTICE").andExpect(status().isNoContent());
        markStep(chapter, "MINI_TEST").andExpect(status().isConflict()); // 3 of 5 right

        practise(chapter, 1);
        markStep(chapter, "MINI_TEST").andExpect(status().isNoContent()); // 4 of 5
        assertThat(jdbc.queryForList("select step from study_plan_steps where student_id = ? order by step",
                String.class, student.getId())).containsExactly("MINI_TEST", "PRACTICE");

        // An earlier visit's answers back no new tick, and a nightly run deletes them.
        jdbc.update("update chapter_practice_answers set answered_at = now() - interval '4 hours' where student_id = ?",
                student.getId());
        markStep(chapter, "PRACTICE").andExpect(status().isConflict());
        practiceLog.purge();
        assertThat(jdbc.queryForObject("select count(*) from chapter_practice_answers where student_id = ?",
                Integer.class, student.getId())).isZero();
    }

    @Test
    void aChaptersPracticeWaitsUntilTheStudentHasGrileToPractise() throws Exception {
        answerTwentyGrile(List.of("A1", "G5"), List.of("A1"));
        JsonNode plan = json(send(put("/api/quiz/en-goal"), as(student), Map.of("targetGrade", 10))
                .andExpect(status().isOk()));
        // A chapter the student never met: no handed-in grile there, so only its lesson can be done for now.
        long unseen = plannedChapters(plan).stream().filter(id -> !id.equals(chapters.get("G5"))).findFirst().orElseThrow();
        assertThat(availableOf(plan, unseen)).containsExactly(
                Map.entry("LESSON", true), Map.entry("PRACTICE", false), Map.entry("MINI_TEST", false));

        openForPractice(unseen, 1);

        assertThat(availableOf(json(mockMvc.perform(get("/api/quiz/study-plan").with(as(student)))), unseen).values())
                .containsOnly(true);
    }

    /** The plan's events in the calendar for one chapter, as step names: the home page's week reads them too. */
    private List<String> calendarSteps(long chapterId) throws Exception {
        String code = chapters.entrySet().stream().filter(e -> e.getValue() == chapterId).findFirst().orElseThrow().getKey();
        LocalDate today = LocalDate.now(ZONE);
        List<String> steps = new ArrayList<>();
        for (JsonNode event : json(mockMvc.perform(get("/api/calendar/events").param("from", today.toString())
                .param("to", today.plusDays(91).toString()).with(as(student))).andExpect(status().isOk()))) {
            if (event.get("type").asString().equals("STUDY_PLAN") && event.get("description").asString().startsWith(code + " · ")) {
                steps.add(event.get("title").asString().replaceFirst(" · .*", ""));
            }
        }
        return steps;
    }

    @Test
    void theCalendarLeavesOutTheStepsDoneAndThoseWaitingForGrile() throws Exception {
        answerTwentyGrile(List.of("A1", "G5"), List.of("A1"));
        JsonNode plan = json(send(put("/api/quiz/en-goal"), as(student), Map.of("targetGrade", 10))
                .andExpect(status().isOk()));
        // A chapter never met has no grile to practise yet: only its lesson is a day's task.
        long unseen = plannedChapters(plan).stream().filter(id -> !id.equals(chapters.get("G5"))).findFirst().orElseThrow();
        assertThat(calendarSteps(unseen)).containsOnly("Plan EN: Lecție");

        long first = plannedChapters(plan).getFirst();
        assertThat(calendarSteps(first)).contains("Plan EN: Lecție");
        markStep(first, "LESSON").andExpect(status().isNoContent());
        assertThat(calendarSteps(first)).doesNotContain("Plan EN: Lecție");
    }

    @Test
    void onlyAChaptersOwnStepsCanBeMarkedAndOnlyOnAChapterThatExists() throws Exception {
        long chapter = chapters.get("A1");

        markStep(chapter, "MOCK").andExpect(status().isBadRequest());
        markStep(chapter, "REVIEW").andExpect(status().isBadRequest());
        markStep(chapter, "ORICE").andExpect(status().isBadRequest());
        markStep(999_999, "LESSON").andExpect(status().isNotFound());
        mockMvc.perform(put("/api/quiz/study-plan/steps/" + chapter + "/LESSON").with(as(parent)).with(csrf()))
                .andExpect(status().isForbidden());

        assertThat(jdbc.queryForObject("select count(*) from study_plan_steps where student_id = ?", Integer.class,
                student.getId())).isZero();
    }

    // --- the daily job ---

    @Test
    void theDailyJobKeepsTodaysEstimateForTheChart() throws Exception {
        answerTwentyGrile(List.of("A1", "G5"), List.of("A1"));

        new EnPredictionSnapshotJob(userRepository, studyPlanService, true).run();
        new EnPredictionSnapshotJob(userRepository, studyPlanService, true).run(); // twice the same day: one row

        JsonNode plan = json(mockMvc.perform(get("/api/quiz/study-plan").with(as(student))));
        JsonNode prediction = json(mockMvc.perform(get("/api/quiz/en-prediction").with(as(student))));
        assertThat(plan.get("history")).hasSize(1);
        assertThat(plan.get("history").get(0).get("day").asString()).isEqualTo(LocalDate.now(ZONE).toString());
        assertThat(plan.get("history").get(0).get("grade").asDouble()).isEqualTo(prediction.get("grade").asDouble());
    }

    @Test
    void aTargetSetBeforeThereWasAnEstimateStartsItsLineAtTheFirstOne() throws Exception {
        send(put("/api/quiz/en-goal"), as(student), Map.of("targetGrade", 9)).andExpect(status().isOk());
        answerTwentyGrile(List.of("A1", "G5"), List.of("A1"));

        new EnPredictionSnapshotJob(userRepository, studyPlanService, true).run();

        JsonNode prediction = json(mockMvc.perform(get("/api/quiz/en-prediction").with(as(student))));
        assertThat(jdbc.queryForObject("select baseline_grade from student_en_goals where student_id = ?",
                Double.class, student.getId())).isEqualTo(prediction.get("grade").asDouble());
    }

    // --- the teacher ---

    @Test
    void theTeacherPinsAChapterIntoTheStudentsPlanAndTakesItOut() throws Exception {
        answerTwentyGrile(List.of("A1", "G5"), List.of("A1"));
        send(put("/api/quiz/en-goal"), as(student), Map.of("targetGrade", 10)).andExpect(status().isOk());
        long a1 = chapters.get("A1");

        JsonNode pinned = json(mockMvc.perform(put("/api/admin/students/" + student.getId() + "/study-plan/pins/" + a1)
                .with(ADMIN).with(csrf())).andExpect(status().isOk()));

        assertThat(plannedChapters(pinned).getFirst()).isEqualTo(a1); // first, though nothing is left to gain there
        assertThat(pinned.get("pins").findValues("chapterId").stream().map(JsonNode::asLong)).containsExactly(a1);
        Map<String, Object> row = lastJournalRow("STUDY_PLAN_PINNED");
        assertThat(((Number) row.get("student_id")).longValue()).isEqualTo(student.getId());
        assertThat((String) row.get("label")).startsWith("A1");
        // The student sees the same plan.
        JsonNode own = json(mockMvc.perform(get("/api/quiz/study-plan").with(as(student))));
        assertThat(plannedChapters(own).getFirst()).isEqualTo(a1);

        JsonNode unpinned = json(mockMvc.perform(delete("/api/admin/students/" + student.getId() + "/study-plan/pins/" + a1)
                .with(ADMIN).with(csrf())).andExpect(status().isOk()));
        assertThat(plannedChapters(unpinned)).doesNotContain(a1);
        assertThat(unpinned.get("pins")).isEmpty();
        assertThat(((Number) lastJournalRow("STUDY_PLAN_UNPINNED").get("student_id")).longValue()).isEqualTo(student.getId());
    }

    @Test
    void pinningAChapterThatDoesNotExistIsANotFound() throws Exception {
        mockMvc.perform(put("/api/admin/students/" + student.getId() + "/study-plan/pins/987654321")
                .with(ADMIN).with(csrf())).andExpect(status().isNotFound());
    }

    @Test
    void theTeacherSeesEachStudentsEstimateAndTargetForTheClass() throws Exception {
        answerTwentyGrile(List.of("A1", "G5"), List.of("A1"));
        JsonNode plan = json(send(put("/api/quiz/en-goal"), as(student), Map.of("targetGrade", 9.5)));

        JsonNode rows = json(mockMvc.perform(get("/api/admin/classes/" + classId + "/en-goals").with(ADMIN))
                .andExpect(status().isOk()));

        assertThat(rows).hasSize(1);
        JsonNode row = rows.get(0);
        assertThat(row.get("studentId").asLong()).isEqualTo(student.getId());
        assertThat(row.get("fullName").asString()).isEqualTo("Ana");
        assertThat(row.get("target").asDouble()).isEqualTo(9.5);
        assertThat(row.get("grade").asDouble()).isEqualTo(plan.get("grade").asDouble());
        assertThat(row.get("behind").asBoolean()).isFalse();
        JsonNode one = json(mockMvc.perform(get("/api/admin/students/" + student.getId() + "/study-plan").with(ADMIN))
                .andExpect(status().isOk()));
        assertThat(one.get("target").asDouble()).isEqualTo(9.5);
    }

    // --- the parent ---

    @Test
    void theParentReadsTheirChildsPlanButNobodyElsesAndCannotChangeIt() throws Exception {
        send(put("/api/quiz/en-goal"), as(student), Map.of("targetGrade", 8.5)).andExpect(status().isOk());

        JsonNode plan = json(mockMvc.perform(get("/api/parent/children/" + student.getId() + "/study-plan").with(as(parent)))
                .andExpect(status().isOk()));
        assertThat(plan.get("target").asDouble()).isEqualTo(8.5);
        JsonNode goal = json(mockMvc.perform(get("/api/parent/children/" + student.getId() + "/en-goal").with(as(parent)))
                .andExpect(status().isOk()));
        assertThat(goal.get("target").asDouble()).isEqualTo(8.5);

        User stranger = userRepository.save(new User("alt-" + System.nanoTime() + "@scoala.ro", "Alt", Role.PARENT));
        mockMvc.perform(get("/api/parent/children/" + student.getId() + "/study-plan").with(as(stranger)))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/parent/children/" + student.getId() + "/en-goal").with(as(stranger)))
                .andExpect(status().isForbidden());
        send(put("/api/quiz/en-goal"), as(parent), Map.of("targetGrade", 10)).andExpect(status().isForbidden());
    }
}
