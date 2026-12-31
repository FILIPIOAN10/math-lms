package ro.mathlms.parent;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.security.test.context.support.WithAnonymousUser;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.quiz.Quiz;
import ro.mathlms.quiz.QuizAttempt;
import ro.mathlms.quiz.QuizAttemptRepository;
import ro.mathlms.quiz.QuizRepository;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Phase 5.1 — the "no data leaks" test: a parent sees ONLY their own children, on every endpoint,
 * even when they put someone else's ids in the URL. Real Postgres + the full security chain.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class ParentAccessIntegrationTest {

    private static final String MARIA = "maria.parinte@scoala.ro"; // parent of Ana
    private static final String ION = "ion.parinte@scoala.ro";     // parent of Dan

    @Autowired private MockMvc mockMvc;
    @Autowired private UserRepository userRepository;
    @Autowired private QuizRepository quizRepository;
    @Autowired private QuizAttemptRepository attemptRepository;

    private User ana;
    private User dan;
    private long anasAttemptId;
    private long dansAttemptId;

    private User student(String email, String name, User parent) {
        User student = new User(email, name, Role.STUDENT);
        student.linkParent(parent);
        return userRepository.saveAndFlush(student);
    }

    private long gradedAttempt(Quiz quiz, User student) {
        QuizAttempt attempt = new QuizAttempt(quiz, student);
        attempt.submit();
        attempt.markGraded(7);
        return attemptRepository.saveAndFlush(attempt).getId();
    }

    @BeforeEach
    void seed() {
        User maria = userRepository.saveAndFlush(new User(MARIA, "Maria Pop", Role.PARENT));
        User ion = userRepository.saveAndFlush(new User(ION, "Ion Rus", Role.PARENT));
        ana = student("ana.copil@scoala.ro", "Ana Pop", maria);
        dan = student("dan.copil@scoala.ro", "Dan Rus", ion);
        Quiz quiz = quizRepository.saveAndFlush(new Quiz("Simulare EN", null));
        anasAttemptId = gradedAttempt(quiz, ana);
        dansAttemptId = gradedAttempt(quiz, dan);
    }

    // --- a parent reads their own child ---

    @Test
    @WithMockUser(username = MARIA, authorities = {"ROLE_PARENT", "STATUS_ACTIVE"})
    void aParentListsOnlyTheirOwnChildren() throws Exception {
        mockMvc.perform(get("/api/parent/children"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[*].fullName", hasItem("Ana Pop")))
                .andExpect(jsonPath("$[*].fullName", not(hasItem("Dan Rus"))));
    }

    @Test
    @WithMockUser(username = MARIA, authorities = {"ROLE_PARENT", "STATUS_ACTIVE"})
    void aParentSeesTheirChildsAttemptsAndResult() throws Exception {
        mockMvc.perform(get("/api/parent/children/" + ana.getId() + "/attempts"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].attemptId", hasItem((int) anasAttemptId)));

        mockMvc.perform(get("/api/parent/children/" + ana.getId() + "/attempts/" + anasAttemptId + "/result"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.quizTitle").value("Simulare EN"));
    }

    @Test
    @WithMockUser(username = MARIA, authorities = {"ROLE_PARENT", "STATUS_ACTIVE"})
    void aParentSeesTheirChildsProgress() throws Exception {
        mockMvc.perform(get("/api/parent/children/" + ana.getId() + "/progress"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].quizTitle").value("Simulare EN"))
                .andExpect(jsonPath("$[0].score").value(7));
    }

    @Test
    @WithMockUser(username = MARIA, authorities = {"ROLE_PARENT", "STATUS_ACTIVE"})
    void aParentCannotReadAnotherChildsProgress() throws Exception {
        mockMvc.perform(get("/api/parent/children/" + dan.getId() + "/progress"))
                .andExpect(status().isForbidden());
    }

    @Test
    @WithMockUser(username = MARIA, authorities = {"ROLE_PARENT", "STATUS_ACTIVE"})
    void aParentGetsTheTipsOfTheirOwnChildOnly() throws Exception {
        mockMvc.perform(get("/api/parent/children/" + ana.getId() + "/tips"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(0))); // no answers yet: nothing to advise on
        mockMvc.perform(get("/api/parent/children/" + dan.getId() + "/tips")).andExpect(status().isForbidden());
    }

    private org.springframework.test.web.servlet.ResultActions pressSeen(User child, long attemptId) throws Exception {
        return mockMvc.perform(post("/api/parent/children/" + child.getId() + "/attempts/" + attemptId + "/seen").with(csrf()));
    }

    @Test
    @WithMockUser(username = MARIA, authorities = {"ROLE_PARENT", "STATUS_ACTIVE"})
    void aParentConfirmsAFinalGradeOnceAndASecondPressKeepsTheFirstDate() throws Exception {
        String result = "/api/parent/children/" + ana.getId() + "/attempts/" + anasAttemptId + "/result";
        mockMvc.perform(get(result)).andExpect(jsonPath("$.parentSeenAt").value(nullValue()));

        pressSeen(ana, anasAttemptId).andExpect(status().isNoContent());
        QuizAttempt attempt = attemptRepository.findById(anasAttemptId).orElseThrow();
        Instant first = attempt.getParentSeenAt();
        assertThat(first).isNotNull();
        pressSeen(ana, anasAttemptId).andExpect(status().isNoContent());
        assertThat(attempt.getParentSeenAt()).isEqualTo(first);
        mockMvc.perform(get(result)).andExpect(jsonPath("$.parentSeenAt").isNotEmpty());

        // The teacher corrects the grade: the parent has not seen this one
        attempt.reopenGrading();
        attemptRepository.saveAndFlush(attempt);
        pressSeen(ana, anasAttemptId).andExpect(status().isBadRequest());
        attempt.markGraded(9);
        assertThat(attempt.getParentSeenAt()).isNull();
    }

    @Test
    @WithMockUser(username = MARIA, authorities = {"ROLE_PARENT", "STATUS_ACTIVE"})
    void aParentCannotConfirmForAnotherParentsChild() throws Exception {
        pressSeen(dan, dansAttemptId).andExpect(status().isForbidden());
        pressSeen(ana, dansAttemptId).andExpect(status().isForbidden());
        assertThat(attemptRepository.findById(dansAttemptId).orElseThrow().getParentSeenAt()).isNull();
    }

    // --- ... and nobody else's ---

    @Test
    @WithMockUser(username = MARIA, authorities = {"ROLE_PARENT", "STATUS_ACTIVE"})
    void aParentCannotReadAnotherParentsChild() throws Exception {
        mockMvc.perform(get("/api/parent/children/" + dan.getId() + "/attempts"))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/parent/children/" + dan.getId() + "/attempts/" + dansAttemptId + "/result"))
                .andExpect(status().isForbidden());
    }

    @Test
    @WithMockUser(username = MARIA, authorities = {"ROLE_PARENT", "STATUS_ACTIVE"})
    void everyChildScopedReadHidesAnotherParentsChild() throws Exception {
        List<MockHttpServletRequestBuilder> requests = List.of(
                get("/api/parent/children/" + dan.getId() + "/attempts"),
                get("/api/parent/children/" + dan.getId() + "/assignments"),
                get("/api/parent/children/" + dan.getId() + "/review"),
                get("/api/parent/children/" + dan.getId() + "/mastery"),
                get("/api/parent/children/" + dan.getId() + "/progress"),
                get("/api/parent/children/" + dan.getId() + "/en-mastery"),
                get("/api/parent/children/" + dan.getId() + "/en-prediction"),
                get("/api/parent/children/" + dan.getId() + "/attempts/" + dansAttemptId + "/result"));

        for (MockHttpServletRequestBuilder request : requests) {
            mockMvc.perform(request).andExpect(status().isForbidden());
        }
    }

    @Test
    @WithMockUser(username = MARIA, authorities = {"ROLE_PARENT", "STATUS_ACTIVE"})
    void anotherStudentsAttemptStaysHiddenEvenWithTheOwnChildsIdInTheUrl() throws Exception {
        mockMvc.perform(get("/api/parent/children/" + ana.getId() + "/attempts/" + dansAttemptId + "/result"))
                .andExpect(status().isForbidden());
    }

    @Test
    @WithMockUser(username = MARIA, authorities = {"ROLE_PARENT", "STATUS_ACTIVE"})
    void anUnknownChildAndAnUnknownAttemptLookExactlyLikeForeignOnes() throws Exception {
        mockMvc.perform(get("/api/parent/children/999999/attempts"))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/parent/children/" + ana.getId() + "/attempts/999999/result"))
                .andExpect(status().isForbidden());
    }

    // --- who may call /api/parent/** at all ---

    @Test
    @WithAnonymousUser
    void anonymousIsUnauthorized() throws Exception {
        mockMvc.perform(get("/api/parent/children")).andExpect(status().isUnauthorized());
    }

    @Test
    @WithMockUser(username = "ana.copil@scoala.ro", authorities = {"ROLE_STUDENT", "STATUS_ACTIVE"})
    void aStudentCannotUseTheParentApi() throws Exception {
        mockMvc.perform(get("/api/parent/children")).andExpect(status().isForbidden());
    }

    @Test
    @WithMockUser(username = "prof@scoala.ro", authorities = {"ROLE_ADMIN", "STATUS_ACTIVE"})
    void anAdminCannotUseTheParentApi() throws Exception {
        mockMvc.perform(get("/api/parent/children")).andExpect(status().isForbidden());
    }

    @Test
    @WithMockUser(username = MARIA, authorities = {"ROLE_PARENT"})
    void aPendingParentIsForbidden() throws Exception {
        mockMvc.perform(get("/api/parent/children")).andExpect(status().isForbidden());
    }
}
