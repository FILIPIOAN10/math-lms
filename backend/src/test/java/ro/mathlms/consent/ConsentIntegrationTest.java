package ro.mathlms.consent;

import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.support.TransactionTemplate;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.auth.EmailService;
import ro.mathlms.auth.JwtCookieSuccessHandler;
import ro.mathlms.auth.JwtService;
import ro.mathlms.auth.StudentRemoval;
import ro.mathlms.content.Enrollment;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.content.SchoolClass;
import ro.mathlms.content.SchoolClassRepository;
import ro.mathlms.digest.WeeklyDigestService;
import ro.mathlms.gdpr.GdprExportService;
import ro.mathlms.notification.NotificationService;
import ro.mathlms.notification.NotificationType;
import ro.mathlms.user.ConsentState;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.ByteArrayInputStream;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipInputStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The agreement a student's account needs (V127), on real Postgres and through the real sign-in cookie: closed until a
 * parent answers (from the email, their account or on paper) or the student says they are 16, confirmed by the teacher
 * where only the student's word stands behind it; and closed again the moment it is taken back.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(properties = {"app.consent.required=true", "app.privacy.operator=Școala de probă",
        "app.privacy.contact=date@scoala.ro", "app.tutor.enabled=true", "app.tutor.token=test-token",
        "app.tutor.student-enabled=true"})
@AutoConfigureMockMvc
class ConsentIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper json;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private TransactionTemplate tx;
    @Autowired private JwtService jwtService;
    @Autowired private UserRepository users;
    @Autowired private SchoolClassRepository classes;
    @Autowired private EnrollmentRepository enrollments;
    @Autowired private StudentConsentRepository consents;
    @Autowired private ConsentEmailHandler emailHandler;
    @Autowired private NotificationService notifications;
    @Autowired private WeeklyDigestService digests;
    @Autowired private GdprExportService exports;
    @Autowired private StudentRemoval studentRemoval;
    @MockitoBean private EmailService emails;

    private String stamp;
    private User prof;
    private User ana;
    private User maria; // Ana's mother, whose account is linked only where a test needs it

    @BeforeEach
    void setUp() {
        stamp = String.valueOf(System.nanoTime());
        prof = account("prof", "Prof Ionescu", Role.TEACHER);
        ana = account("ana", "Ana Pop", Role.STUDENT);
        maria = account("maria", "Maria Pop", Role.PARENT);
        inClassOf("8A", prof, ana);
    }

    // --- closed until someone agrees ---

    @Test
    void aStudentWithoutTheAgreementOpensOnlyThePageThatAsksForIt() throws Exception {
        assertThat(read(call(ana, "GET", "/api/auth/me", null).andExpect(status().isOk())).get("consentNeeded").asBoolean()).isTrue();
        assertThat(mine(ana).get("state").asString()).isEqualTo("NOT_ASKED");

        for (String closed : List.of("/api/quiz/quizzes", "/api/me/account", "/api/notifications", "/api/classes",
                "/api/calendar/subscription", "/api/messages/conversations")) {
            call(ana, "GET", closed, null).andExpect(status().isForbidden());
        }
        // Their own data stays theirs, and nobody else is asked.
        call(ana, "POST", "/api/users/gdpr/export", null).andExpect(status().is2xxSuccessful());
        assertThat(read(call(prof, "GET", "/api/auth/me", null)).get("consentNeeded").asBoolean()).isFalse();
        call(maria, "GET", "/api/notifications", null).andExpect(status().isOk());
    }

    @Test
    void nothingIsSentToThemAndNoSummaryOfTheirWeekIsMade() {
        tx.executeWithoutResult(s -> notifications.notifyMany(List.of(ana, maria), NotificationType.ANNOUNCEMENT, "Anunț", "x", "/"));

        assertThat(bells(ana)).isEmpty();
        assertThat(bells(maria)).containsExactly("Anunț");
        assertThat(digests.publish(ana, digests.lastWeekStart())).isFalse();
    }

    @Test
    void theirCalendarLinkStopsWithTheirAccount() throws Exception {
        agreeOnPaper(ana);
        String link = read(call(ana, "POST", "/api/calendar/subscription", null).andExpect(status().isOk())).get("feedUrl").asString();
        String feed = link.substring(link.indexOf("/api/"));
        call(null, "GET", feed, null).andExpect(status().isOk());

        call(ana, "DELETE", "/api/consent", null).andExpect(status().isNoContent());

        call(null, "GET", feed, null).andExpect(status().isNotFound());
    }

    // --- 16 or older ---

    @Test
    void fromSixteenTheStudentAgreesForThemselvesAndTheLinkedParentIsTold() throws Exception {
        link(ana, maria);

        call(ana, "POST", "/api/consent/own", Map.of("ai", false)).andExpect(status().isNoContent());

        // Their word alone opens nothing: a teacher confirms it.
        call(ana, "GET", "/api/quiz/quizzes", null).andExpect(status().isForbidden());
        assertThat(mine(ana).get("state").asString()).isEqualTo("TO_CONFIRM");
        assertThat(bells(prof)).containsExactly("De confirmat: acordul pentru Ana Pop");
        call(ana, "POST", "/api/consent/own", Map.of("ai", false)).andExpect(status().isConflict());
        call(ana, "POST", "/api/consent/parent-request", Map.of("parentEmail", "x." + stamp + "@mail.ro")).andExpect(status().isConflict());

        confirm(ana);

        call(ana, "GET", "/api/quiz/quizzes", null).andExpect(status().isOk());
        assertThat(read(call(ana, "GET", "/api/auth/me", null)).get("consentNeeded").asBoolean()).isFalse();
        JsonNode mine = mine(ana);
        assertThat(mine.get("state").asString()).isEqualTo("GIVEN");
        assertThat(mine.get("answeredBy").asString()).isEqualTo("STUDENT");
        assertThat(jdbc.queryForObject("select notice_version from student_consents where student_id = ?", String.class, ana.getId()))
                .isEqualTo(PrivacyProperties.NOTICE_VERSION);
        assertThat(bells(maria)).containsExactly("Ana Pop a spus că are 16 ani");
        call(ana, "POST", "/api/consent/own", Map.of("ai", true)).andExpect(status().isConflict());
    }

    @Test
    void theLinkedParentSaysTheChildIsUnderSixteenAndAnswersInstead() throws Exception {
        link(ana, maria);
        call(ana, "POST", "/api/consent/own", Map.of("ai", true)).andExpect(status().isNoContent());
        confirm(ana);

        // Without saying the child is under 16, the child's own answer stays.
        answerFromAccount(maria, ana, false, false).andExpect(status().isBadRequest());
        call(ana, "GET", "/api/quiz/quizzes", null).andExpect(status().isOk());

        answerFromAccount(maria, ana, false, true).andExpect(status().isNoContent());
        call(ana, "GET", "/api/quiz/quizzes", null).andExpect(status().isForbidden());
        assertThat(mine(ana).get("state").asString()).isEqualTo("REFUSED");
    }

    @Test
    void theLinkedParentNeedsNoTeacherToAnswerForAChildWhoSaidSixteen() throws Exception {
        link(ana, maria);
        call(ana, "POST", "/api/consent/own", Map.of("ai", true)).andExpect(status().isNoContent());

        answerFromAccount(maria, ana, true, true).andExpect(status().isNoContent());

        assertThat(mine(ana).get("answeredBy").asString()).isEqualTo("PARENT_ACCOUNT");
        assertThat(state(ana)).isEqualTo(ConsentState.GIVEN);
        assertThat(mine(ana).get("ai").asBoolean()).isFalse(); // the parent did not agree to it
    }

    // --- the teacher confirms who answered (V129) ---

    /** The hole this closes: a second address of the student's own, written as the parent's. */
    @Test
    void anAnswerFromAnAddressTheStudentTypedOpensNothingUntilTheTeacherConfirmsIt() throws Exception {
        String second = "ana.a.doua." + stamp + "@mail.ro";
        ask(ana, second);
        String code = codeSentTo(second);

        JsonNode answered = read(answerWithAi(code).andExpect(status().isOk()));

        assertThat(answered.get("state").asString()).isEqualTo("TO_CONFIRM");
        call(ana, "GET", "/api/quiz/quizzes", null).andExpect(status().isForbidden());
        assertThat(bells(ana)).isEmpty();
        sendQueuedEmails(ana);
        verify(emails).sendConsentConfirmation(second, "Ana Pop", code, true);
        verify(emails, never()).sendConsentGiven(any(), any());
        JsonNode row = rowOf(prof, ana); // what the teacher decides on
        assertThat(row.get("parentEmail").asString()).isEqualTo(second);
        assertThat(row.get("parentName").asString()).isEqualTo("Maria Pop");
        assertThat(row.get("ai").asBoolean()).isTrue();
        // Answered again, the teacher is not told again.
        answerWithAi(code).andExpect(status().isOk());
        assertThat(bells(prof)).containsExactly("De confirmat: acordul pentru Ana Pop");

        // It was not a parent: the link dies, and the student is asked from the start.
        call(prof, "POST", "/api/admin/consents/" + ana.getId() + "/ask-again", null).andExpect(status().isNoContent());
        answerWithAi(code).andExpect(status().isGone());
        assertThat(mine(ana).get("state").asString()).isEqualTo("NOT_ASKED");
        assertThat(mine(ana).get("ai").asBoolean()).isFalse();
    }

    @Test
    void onceConfirmedTheParentsLinkNeedsNobodyElse() throws Exception {
        String mama = "mama." + stamp + "@mail.ro";
        ask(ana, mama);
        String code = codeSentTo(mama);
        answerWithAi(code).andExpect(status().isOk());
        confirm(ana);
        assertThat(mine(ana).get("ai").asBoolean()).isTrue();
        sendQueuedEmails(ana);
        verify(emails).sendConsentGiven(ana.getEmail(), "Ana Pop");

        answerFromLink(code, null, false, false).andExpect(status().isOk());
        answerFromLink(code, "Maria Pop", true, true).andExpect(status().isOk());

        call(ana, "GET", "/api/quiz/quizzes", null).andExpect(status().isOk());
        assertThat(journal(ana)).containsExactly("CONSENT_REQUESTED", "CONSENT_GIVEN", "CONSENT_CONFIRMED", "CONSENT_REFUSED",
                "CONSENT_GIVEN");
    }

    @Test
    void aNoCountsAtOnceEvenFromAnAddressNobodyConfirmed() throws Exception {
        ask(ana, "tata." + stamp + "@mail.ro");
        String code = codeSentTo("tata." + stamp + "@mail.ro");
        agreeOnPaper(ana);
        // The paper stands: such an address may stop the account, not change what was agreed (the AI, for one).
        answerWithAi(code).andExpect(status().isConflict());
        assertThat(mine(ana).get("ai").asBoolean()).isFalse();
        call(ana, "GET", "/api/quiz/quizzes", null).andExpect(status().isOk());

        answerFromLink(code, null, false, false).andExpect(status().isOk());

        call(ana, "GET", "/api/quiz/quizzes", null).andExpect(status().isForbidden());
        answerFromLink(code, "Ion Pop", true, true).andExpect(status().isOk());
        assertThat(state(ana)).isEqualTo(ConsentState.TO_CONFIRM);
    }

    @Test
    void anAddressTheTeacherWroteNeedsNoConfirmationButOneTheySentAgainDoes() throws Exception {
        String typed = "scrisa.de.elev." + stamp + "@mail.ro";
        ask(ana, typed);
        askAsTeacher(typed).andExpect(status().isNoContent());
        answerFromLink(codeSentTo(typed), "Cineva", true, true).andExpect(status().isOk());
        assertThat(state(ana)).isEqualTo(ConsentState.TO_CONFIRM);

        String known = "mama." + stamp + "@mail.ro";
        askAsTeacher(known).andExpect(status().isNoContent());
        ask(ana, null); // the student sends it again, to the same address: still the teacher's
        answerFromLink(codeSentTo(known), "Maria Pop", true, true).andExpect(status().isOk());

        assertThat(state(ana)).isEqualTo(ConsentState.GIVEN);
    }

    @Test
    void theTeacherConfirmsOnlyTheAnswerOnTheirScreenAndOnlyForTheirStudents() throws Exception {
        call(ana, "POST", "/api/consent/own", Map.of("ai", false)).andExpect(status().isNoContent());
        String seen = rowOf(prof, ana).get("answeredAt").asString();
        // Meanwhile a colleague has the student asked again, and another answer comes.
        call(prof, "POST", "/api/admin/consents/" + ana.getId() + "/ask-again", null).andExpect(status().isNoContent());
        confirm(prof, ana, seen).andExpect(status().isConflict());
        ask(ana, "alta." + stamp + "@mail.ro");
        answerFromLink(codeSentTo("alta." + stamp + "@mail.ro"), "Altcineva", true, true).andExpect(status().isOk());

        confirm(prof, ana, seen).andExpect(status().isConflict()).andExpect(content().string(containsString("s-a schimbat")));
        assertThat(state(ana)).isEqualTo(ConsentState.TO_CONFIRM);

        String now = rowOf(prof, ana).get("answeredAt").asString();
        confirm(account("alt-prof", "Alt Prof", Role.TEACHER), ana, now).andExpect(status().isNotFound());
        confirm(ana, ana, now).andExpect(status().isForbidden());
        confirm(prof, ana, now).andExpect(status().isNoContent());
        confirm(prof, ana, now).andExpect(status().isNoContent()); // pressed twice
        assertThat(journal(ana)).containsOnlyOnce("CONSENT_CONFIRMED");
    }

    // --- under 16: the parent's email ---

    @Test
    void underSixteenAParentAgreesFromTheEmailWithoutAnAccount() throws Exception {
        ask(ana, "Mama.Anei." + stamp + "@Mail.ro");
        call(ana, "GET", "/api/quiz/quizzes", null).andExpect(status().isForbidden());
        String code = codeSentTo("mama.anei." + stamp + "@mail.ro");

        JsonNode request = read(call(null, "POST", "/api/public/consent/view", Map.of("code", code)).andExpect(status().isOk()));
        assertThat(request.get("studentName").asString()).isEqualTo("Ana Pop");
        assertThat(request.get("classes").get(0).asString()).isEqualTo("8A " + stamp);
        assertThat(request.get("state").asString()).isEqualTo("WAITING");

        answerFromLink(code, "Maria Pop", true, false).andExpect(status().isBadRequest())
                .andExpect(content().string(containsString("nu a împlinit 16 ani")));
        answerFromLink(code, " ", true, true).andExpect(status().isBadRequest())
                .andExpect(content().string(containsString("numele")));
        answerFromLink(code, "Maria Pop", true, true).andExpect(status().isOk());
        confirm(ana);

        call(ana, "GET", "/api/quiz/quizzes", null).andExpect(status().isOk());
        assertThat(mine(ana).get("answeredBy").asString()).isEqualTo("PARENT_EMAIL");
        sendQueuedEmails(ana);
        verify(emails).sendConsentConfirmation("mama.anei." + stamp + "@mail.ro", "Ana Pop", code, false);
        verify(emails).sendConsentGiven(ana.getEmail(), "Ana Pop");

        // The same link takes it back, with one press.
        answerFromLink(code, null, false, false).andExpect(status().isOk());
        call(ana, "GET", "/api/quiz/quizzes", null).andExpect(status().isForbidden());
        assertThat(journal(ana)).containsExactly("CONSENT_REQUESTED", "CONSENT_GIVEN", "CONSENT_CONFIRMED", "CONSENT_REFUSED");
    }

    @Test
    void aCorrectedAddressMakesTheFirstLinkUseless() throws Exception {
        ask(ana, "gresit." + stamp + "@mail.ro");
        String first = codeSentTo("gresit." + stamp + "@mail.ro");

        ask(ana, "corect." + stamp + "@mail.ro");
        String second = codeSentTo("corect." + stamp + "@mail.ro");

        call(null, "POST", "/api/public/consent/view", Map.of("code", first)).andExpect(status().isGone());
        answerFromLink(first, "Cineva", true, true).andExpect(status().isGone());
        assertThat(mine(ana).get("state").asString()).isEqualTo("WAITING");
        // Sent again to the same address, the link stays: whichever of the two emails the parent opens works.
        ask(ana, null);
        assertThat(codeSentTo("corect." + stamp + "@mail.ro", 2)).isEqualTo(second);
    }

    @Test
    void theEmailOfAnAddressCorrectedMeanwhileIsNotSent() throws Exception {
        ask(ana, "gresit." + stamp + "@mail.ro");
        ask(ana, "corect." + stamp + "@mail.ro");

        sendQueuedEmails(ana);

        verify(emails, never()).sendConsentRequest(eq("gresit." + stamp + "@mail.ro"), any(), any(), any());
        verify(emails).sendConsentRequest(eq("corect." + stamp + "@mail.ro"), eq("Ana Pop"), eq(List.of("8A " + stamp)), anyString());
    }

    @Test
    void theStudentsOwnAddressIsNoParents() throws Exception {
        call(ana, "POST", "/api/consent/parent-request", Map.of("parentEmail", ana.getEmail().toUpperCase()))
                .andExpect(status().isBadRequest()).andExpect(content().string(containsString("adresa elevului")));
        call(ana, "POST", "/api/consent/parent-request", Map.of()).andExpect(status().isBadRequest());
        call(ana, "POST", "/api/consent/parent-request", Map.of("parentEmail", "nu e o adresă")).andExpect(status().isBadRequest());
        assertThat(mine(ana).get("state").asString()).isEqualTo("NOT_ASKED");
    }

    @Test
    void aStudentCannotGoAroundAParentWhoWasAskedOrSaidNo() throws Exception {
        ask(ana, "tata." + stamp + "@mail.ro");
        call(ana, "POST", "/api/consent/own", Map.of("ai", false)).andExpect(status().isConflict());

        String code = codeSentTo("tata." + stamp + "@mail.ro");
        answerFromLink(code, null, false, false).andExpect(status().isOk());

        call(ana, "POST", "/api/consent/own", Map.of("ai", false)).andExpect(status().isConflict());
        call(ana, "POST", "/api/consent/parent-request", Map.of("parentEmail", "alt." + stamp + "@mail.ro")).andExpect(status().isConflict());
        assertThat(bells(prof)).containsExactly("Un părinte nu e de acord: Ana Pop");
        // Said twice, told once. And the parent may still change their mind.
        answerFromLink(code, null, false, false).andExpect(status().isOk());
        assertThat(bells(prof)).hasSize(1);
        answerFromLink(code, "Ion Pop", true, true).andExpect(status().isOk());
        confirm(ana);
        call(ana, "GET", "/api/quiz/quizzes", null).andExpect(status().isOk());
    }

    @Test
    void aParentWhoRefusesMayAskForTheChildsDataToBeDeleted() throws Exception {
        User admin = account("admin", "Admin", Role.ADMIN);
        ask(ana, "tata." + stamp + "@mail.ro");
        String code = codeSentTo("tata." + stamp + "@mail.ro");

        call(null, "POST", "/api/public/consent/answer", Map.of("code", code, "agree", false, "erase", true)).andExpect(status().isOk());

        assertThat(bells(admin)).contains("De șters: datele lui Ana Pop");
        assertThat(rowOf(prof, ana).get("erasureRequested").asBoolean()).isTrue();

        studentRemoval.removeStudent(ana.getId());
        assertThat(jdbc.queryForObject("select count(*) from student_consents where student_id = ?", Integer.class, ana.getId())).isZero();
        call(null, "POST", "/api/public/consent/view", Map.of("code", code)).andExpect(status().isGone());
    }

    // --- under 16: the parent's own account ---

    @Test
    void theLinkedParentIsAskedInTheAppAndAnswersThere() throws Exception {
        link(ana, maria);
        ask(ana, "altcineva." + stamp + "@mail.ro"); // the linked account comes first
        assertThat(bells(maria)).containsExactly("Ana Pop are nevoie de acordul tău");
        assertThat(codeSentTo(maria.getEmail())).isNotBlank();

        JsonNode child = read(call(maria, "GET", "/api/parent/consents", null).andExpect(status().isOk())).get(0);
        assertThat(child.get("studentId").asLong()).isEqualTo(ana.getId());
        assertThat(child.get("state").asString()).isEqualTo("WAITING");
        answerFromAccount(maria, ana, true, true).andExpect(status().isNoContent());

        call(ana, "GET", "/api/quiz/quizzes", null).andExpect(status().isOk());
        assertThat(rowOf(prof, ana).get("parentName").asString()).isEqualTo("Maria Pop");
        User stranger = account("alt-parinte", "Alt Părinte", Role.PARENT);
        assertThat(read(call(stranger, "GET", "/api/parent/consents", null))).isEmpty();
        answerFromAccount(stranger, ana, false, true).andExpect(status().isNotFound());
        call(ana, "GET", "/api/quiz/quizzes", null).andExpect(status().isOk());
    }

    // --- the teacher ---

    @Test
    void theTeacherWritesDownAgreementsOnPaperForTheirOwnStudentsOnly() throws Exception {
        User dan = account("dan", "Dan Rus", Role.STUDENT);
        inClassOf("7B", prof, dan);
        User other = account("alt-elev", "Alt Elev", Role.STUDENT);
        inClassOf("8C", account("alt-prof", "Alt Prof", Role.TEACHER), other);

        assertThat(read(call(prof, "GET", "/api/admin/consents", null).andExpect(status().isOk())).valueStream()
                .map(row -> row.get("studentId").asLong())).containsExactlyInAnyOrder(ana.getId(), dan.getId());
        call(prof, "POST", "/api/admin/consents/paper", Map.of("studentIds", List.of(ana.getId(), other.getId()), "ai", false))
                .andExpect(status().isNotFound());
        assertThat(state(ana)).isEqualTo(ConsentState.NOT_ASKED); // all or none

        call(prof, "POST", "/api/admin/consents/paper", Map.of("studentIds", List.of(ana.getId(), dan.getId()), "ai", false))
                .andExpect(status().isNoContent());
        call(ana, "GET", "/api/quiz/quizzes", null).andExpect(status().isOk());
        call(dan, "GET", "/api/quiz/quizzes", null).andExpect(status().isOk());
        assertThat(rowOf(prof, dan).get("answeredBy").asString()).isEqualTo("PAPER");
        for (String action : List.of("request", "withdraw", "ask-again")) {
            call(prof, "POST", "/api/admin/consents/" + other.getId() + "/" + action, Map.of("parentEmail", "x@mail.ro"))
                    .andExpect(status().isNotFound());
        }
    }

    @Test
    void aStudentWhoSaidSixteenButIsNotIsAskedAgainOrTheirParentIs() throws Exception {
        call(ana, "POST", "/api/consent/own", Map.of("ai", false)).andExpect(status().isNoContent());

        call(prof, "POST", "/api/admin/consents/" + ana.getId() + "/ask-again", null).andExpect(status().isNoContent());
        call(ana, "GET", "/api/quiz/quizzes", null).andExpect(status().isForbidden());
        assertThat(mine(ana).get("state").asString()).isEqualTo("NOT_ASKED");

        call(ana, "POST", "/api/consent/own", Map.of("ai", false)).andExpect(status().isNoContent());
        call(prof, "POST", "/api/admin/consents/" + ana.getId() + "/request", Map.of("parentEmail", "mama." + stamp + "@mail.ro"))
                .andExpect(status().isNoContent());
        call(ana, "GET", "/api/quiz/quizzes", null).andExpect(status().isForbidden());
        answerFromLink(codeSentTo("mama." + stamp + "@mail.ro"), "Maria Pop", true, true).andExpect(status().isOk());

        // A parent's answer is not asked for twice, nor replaced by a paper noted later.
        call(prof, "POST", "/api/admin/consents/" + ana.getId() + "/request", Map.of("parentEmail", "mama." + stamp + "@mail.ro"))
                .andExpect(status().isConflict());
        agreeOnPaper(ana);
        assertThat(rowOf(prof, ana).get("answeredBy").asString()).isEqualTo("PARENT_EMAIL");

        call(prof, "POST", "/api/admin/consents/" + ana.getId() + "/withdraw", null).andExpect(status().isNoContent());
        assertThat(state(ana)).isEqualTo(ConsentState.REFUSED);
    }

    // --- taking it back, and the AI ---

    @Test
    void aStudentWhoAgreedForThemselvesTakesItBackAndIsAskedFromTheStart() throws Exception {
        call(ana, "POST", "/api/consent/own", Map.of("ai", false)).andExpect(status().isNoContent());
        confirm(ana);

        call(ana, "DELETE", "/api/consent", null).andExpect(status().isNoContent());

        call(ana, "GET", "/api/quiz/quizzes", null).andExpect(status().isForbidden());
        assertThat(mine(ana).get("state").asString()).isEqualTo("NOT_ASKED");
        assertThat(bells(prof)).containsExactly("De confirmat: acordul pentru Ana Pop", "Ana Pop și-a retras acordul");
        call(ana, "POST", "/api/consent/own", Map.of("ai", false)).andExpect(status().isNoContent()); // theirs to give again
    }

    /** A child who took the parent's answer back could then say "16", and switch on the AI the parent had not agreed to. */
    @Test
    void takingBackAParentsAgreementIsNoWayAroundTheParent() throws Exception {
        String mama = "mama." + stamp + "@mail.ro";
        ask(ana, mama);
        String code = codeSentTo(mama);
        answerFromLink(code, "Maria Pop", true, true).andExpect(status().isOk()); // the account, not the AI
        confirm(ana);

        call(ana, "DELETE", "/api/consent", null).andExpect(status().isNoContent());

        call(ana, "GET", "/api/quiz/quizzes", null).andExpect(status().isForbidden());
        assertThat(mine(ana).get("state").asString()).isEqualTo("WITHDRAWN");
        call(ana, "POST", "/api/consent/own", Map.of("ai", true)).andExpect(status().isConflict())
                .andExpect(content().string(containsString("spune-i profesorului")));
        call(ana, "POST", "/api/consent/parent-request", Map.of("parentEmail", "alt." + stamp + "@mail.ro"))
                .andExpect(status().isConflict());
        assertThat(state(ana)).isEqualTo(ConsentState.WITHDRAWN);
        assertThat(bells(prof)).containsExactly("De confirmat: acordul pentru Ana Pop", "Ana Pop și-a retras acordul");

        // The parent finds out, and the link they already have opens the account again.
        sendQueuedEmails(ana);
        verify(emails).sendConsentWithdrawn(mama, "Ana Pop", code);
        assertThat(read(call(null, "POST", "/api/public/consent/view", Map.of("code", code)).andExpect(status().isOk()))
                .get("state").asString()).isEqualTo("WITHDRAWN");
        answerFromLink(code, "Maria Pop", true, true).andExpect(status().isOk());
        call(ana, "GET", "/api/quiz/quizzes", null).andExpect(status().isOk());
        assertThat(journal(ana)).containsExactly("CONSENT_REQUESTED", "CONSENT_GIVEN", "CONSENT_CONFIRMED", "CONSENT_WITHDRAWN",
                "CONSENT_GIVEN");
    }

    @Test
    void theLinkedParentIsToldInTheAppAndMaySayNoInstead() throws Exception {
        link(ana, maria);
        answerFromAccount(maria, ana, true, true).andExpect(status().isNoContent());

        call(ana, "DELETE", "/api/consent", null).andExpect(status().isNoContent());

        assertThat(bells(maria)).containsExactly("Ana Pop a retras acordul pentru cont");
        sendQueuedEmails(ana);
        verify(emails, never()).sendConsentWithdrawn(any(), any(), any());
        assertThat(read(call(maria, "GET", "/api/parent/consents", null)).get(0).get("state").asString()).isEqualTo("WITHDRAWN");
        answerFromAccount(maria, ana, false, false).andExpect(status().isNoContent());
        assertThat(state(ana)).isEqualTo(ConsentState.REFUSED);
        assertThat(bells(prof)).containsExactly("Ana Pop și-a retras acordul", "Un părinte nu e de acord: Ana Pop");
    }

    @Test
    void theTeacherOpensItAgainOnPaperOrHasAStudentWhoTurnedSixteenAskedAgain() throws Exception {
        ask(ana, "nimeni." + stamp + "@mail.ro"); // never answered: the agreement came on paper
        agreeOnPaper(ana);

        call(ana, "DELETE", "/api/consent", null).andExpect(status().isNoContent());
        assertThat(rowOf(prof, ana).get("state").asString()).isEqualTo("WITHDRAWN");
        sendQueuedEmails(ana);
        verify(emails, never()).sendConsentWithdrawn(any(), any(), any()); // nobody agreed from that address
        agreeOnPaper(ana);
        call(ana, "GET", "/api/quiz/quizzes", null).andExpect(status().isOk());

        call(ana, "DELETE", "/api/consent", null).andExpect(status().isNoContent());
        call(prof, "POST", "/api/admin/consents/" + ana.getId() + "/ask-again", null).andExpect(status().isNoContent());
        call(ana, "POST", "/api/consent/own", Map.of("ai", false)).andExpect(status().isNoContent());
        confirm(ana);
        call(ana, "GET", "/api/quiz/quizzes", null).andExpect(status().isOk());
    }

    @Test
    void theAiIsASeparateAgreementThatOnlyWhoAgreedMayGiveAndTheStudentMayAlwaysTakeBack() throws Exception {
        String box = "/api/quiz/tutor";
        call(prof, "POST", "/api/admin/consents/paper", Map.of("studentIds", List.of(ana.getId()), "ai", true)).andExpect(status().isNoContent());
        assertThat(read(call(ana, "GET", box, null).andExpect(status().isOk())).get("enabled").asBoolean()).isTrue();

        call(ana, "PUT", "/api/consent/ai", Map.of("ai", false)).andExpect(status().isNoContent());
        assertThat(read(call(ana, "GET", box, null)).get("enabled").asBoolean()).isFalse();
        call(ana, "PUT", "/api/consent/ai", Map.of("ai", true)).andExpect(status().isConflict()); // a parent's to give

        // Who agreed for themselves switches it on and off as they like.
        call(prof, "POST", "/api/admin/consents/" + ana.getId() + "/ask-again", null).andExpect(status().isNoContent());
        call(ana, "POST", "/api/consent/own", Map.of("ai", false)).andExpect(status().isNoContent());
        confirm(ana);
        call(ana, "PUT", "/api/consent/ai", Map.of("ai", true)).andExpect(status().isNoContent());
        assertThat(read(call(ana, "GET", box, null)).get("enabled").asBoolean()).isTrue();
    }

    // --- the privacy page and the person's own data ---

    @Test
    void thePrivacyPageNamesWhoAnswersAndWhichAiFunctionsAreOn() throws Exception {
        JsonNode page = read(call(null, "GET", "/api/public/privacy", null).andExpect(status().isOk()));

        assertThat(page.get("operator").asString()).isEqualTo("Școala de probă");
        assertThat(page.get("contact").asString()).isEqualTo("date@scoala.ro");
        assertThat(page.get("version").asString()).isEqualTo(PrivacyProperties.NOTICE_VERSION);
        assertThat(page.get("aiQuestions").asBoolean()).isTrue();
        assertThat(page.get("aiPhotos").asBoolean()).isTrue(); // the test settings switch the fake grader on
    }

    @Test
    void theExportHasTheAgreementAndAnErasedParentLeavesTheirAddressBehind() throws Exception {
        link(ana, maria);
        ask(ana, null);
        answerFromAccount(maria, ana, true, true).andExpect(status().isNoContent());

        JsonNode anas = manifest(ana).get("consent");
        assertThat(anas.get("state").asString()).isEqualTo("GIVEN");
        assertThat(anas.get("requestSentTo").asString()).isEqualTo(maria.getEmail());
        assertThat(anas.get("parentName").asString()).isEqualTo("Maria Pop");
        assertThat(manifest(maria).get("consentsGivenAsParent")).hasSize(1);

        tx.executeWithoutResult(s -> consents.forgetAddress(maria.getEmail().toUpperCase()));
        assertThat(rowOf(prof, ana).get("parentEmail").isNull()).isTrue();
        assertThat(rowOf(prof, ana).get("state").asString()).isEqualTo("GIVEN");
    }

    // --- helpers ---

    private User account(String name, String fullName, Role role) {
        User user = User.registerLocal(name + "." + stamp + "@scoala.ro", fullName, "HASH", role);
        user.verifyEmail();
        user.approve(role);
        return users.save(user);
    }

    private void inClassOf(String className, User teacher, User... students) {
        SchoolClass schoolClass = new SchoolClass(className + " " + stamp, null);
        schoolClass.assignTeacher(teacher.getId());
        SchoolClass saved = classes.save(schoolClass);
        for (User student : students) {
            enrollments.save(new Enrollment(student, saved));
        }
    }

    private void link(User student, User parent) {
        User fresh = users.findById(student.getId()).orElseThrow();
        fresh.linkParent(parent);
        users.save(fresh);
    }

    /** A request with this person's own session cookie, as the browser sends it; {@code null} = signed out. */
    private ResultActions call(User who, String method, String path, Object body) throws Exception {
        MockHttpServletRequestBuilder request = request(HttpMethod.valueOf(method), path).with(csrf());
        if (who != null) {
            request.cookie(new Cookie(JwtCookieSuccessHandler.COOKIE_NAME, jwtService.generateToken(who)));
        }
        if (body != null) {
            request.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body));
        }
        return mockMvc.perform(request);
    }

    private JsonNode read(ResultActions result) throws Exception {
        return json.readTree(result.andReturn().getResponse().getContentAsByteArray());
    }

    private JsonNode mine(User student) throws Exception {
        return read(call(student, "GET", "/api/consent", null).andExpect(status().isOk()));
    }

    private JsonNode rowOf(User teacher, User student) throws Exception {
        return read(call(teacher, "GET", "/api/admin/consents", null).andExpect(status().isOk())).valueStream()
                .filter(row -> row.get("studentId").asLong() == student.getId()).findFirst().orElseThrow();
    }

    private ConsentState state(User student) {
        return users.findById(student.getId()).orElseThrow().getConsentState();
    }

    private void ask(User student, String parentEmail) throws Exception {
        call(student, "POST", "/api/consent/parent-request", parentEmail == null ? Map.of() : Map.of("parentEmail", parentEmail))
                .andExpect(status().isNoContent());
    }

    private void agreeOnPaper(User student) throws Exception {
        call(prof, "POST", "/api/admin/consents/paper", Map.of("studentIds", List.of(student.getId()), "ai", false))
                .andExpect(status().isNoContent());
    }

    private ResultActions askAsTeacher(String parentEmail) throws Exception {
        return call(prof, "POST", "/api/admin/consents/" + ana.getId() + "/request", Map.of("parentEmail", parentEmail));
    }

    /** The teacher confirms the answer their list shows now. */
    private void confirm(User student) throws Exception {
        confirm(prof, student, rowOf(prof, student).get("answeredAt").asString()).andExpect(status().isNoContent());
    }

    private ResultActions confirm(User who, User student, String answeredAt) throws Exception {
        return call(who, "POST", "/api/admin/consents/confirm",
                Map.of("answers", List.of(Map.of("studentId", student.getId(), "answeredAt", answeredAt))));
    }

    private ResultActions answerWithAi(String code) throws Exception {
        return call(null, "POST", "/api/public/consent/answer",
                Map.of("code", code, "parentName", "Maria Pop", "agree", true, "guardian", true, "ai", true));
    }

    private ResultActions answerFromLink(String code, String name, boolean agree, boolean guardian) throws Exception {
        Map<String, Object> answer = new HashMap<>(Map.of("code", code, "agree", agree, "guardian", guardian));
        answer.put("parentName", name);
        return call(null, "POST", "/api/public/consent/answer", answer);
    }

    private ResultActions answerFromAccount(User parent, User child, boolean agree, boolean guardian) throws Exception {
        return call(parent, "POST", "/api/parent/children/" + child.getId() + "/consent", Map.of("agree", agree, "guardian", guardian));
    }

    /** What the outbox does with the student's waiting emails, which nothing polls in the tests. */
    private void sendQueuedEmails(User student) {
        String ours = "%\"studentId\":" + student.getId() + ",%";
        List<String> payloads = jdbc.queryForList("select payload from outbox_event where event_type = 'CONSENT_EMAIL'"
                + " and status = 'PENDING' and payload like ? order by id", String.class, ours);
        jdbc.update("update outbox_event set status = 'DONE' where event_type = 'CONSENT_EMAIL' and payload like ?", ours);
        payloads.forEach(payload -> tx.executeWithoutResult(s -> emailHandler.handle(payload)));
    }

    private String codeSentTo(String address) {
        return codeSentTo(address, 1);
    }

    private String codeSentTo(String address, int times) {
        sendQueuedEmails(ana);
        ArgumentCaptor<String> code = ArgumentCaptor.captor();
        verify(emails, times(times)).sendConsentRequest(eq(address), eq("Ana Pop"), any(), code.capture());
        return code.getValue();
    }

    private List<String> bells(User who) {
        return jdbc.queryForList("select title from notifications where user_id = ? order by id", String.class, who.getId());
    }

    private List<String> journal(User student) {
        assertThat(jdbc.queryForList("select concat(label, ' ', details) from admin_audit_log where student_id = ?", String.class, student.getId()))
                .noneMatch(text -> text.contains("Pop") || text.contains("@"));
        return jdbc.queryForList("select action from admin_audit_log where student_id = ? order by id", String.class, student.getId());
    }

    private JsonNode manifest(User who) throws Exception {
        try (ZipInputStream zip = new ZipInputStream(new ByteArrayInputStream(exports.exportZip(who.getEmail())))) {
            assertThat(zip.getNextEntry().getName()).isEqualTo("manifest.json");
            return json.readTree(zip.readAllBytes());
        }
    }
}
