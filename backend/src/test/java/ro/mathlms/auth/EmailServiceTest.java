package ro.mathlms.auth;

import ro.mathlms.common.FrontendProperties;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.mail.MailSendException;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

class EmailServiceTest {

    private static final String FRONTEND = "http://localhost:5173";
    private static final String FROM = "no-reply@mathlms.ro";

    private JavaMailSender mailSender;
    private EmailService service;

    @BeforeEach
    void setUp() {
        mailSender = mock(JavaMailSender.class);
        service = new EmailService(mailSender, new FrontendProperties(FRONTEND), FROM, "", "", "profesor@gmail.com");
    }

    private SimpleMailMessage captureSentMessage() {
        ArgumentCaptor<SimpleMailMessage> captor = ArgumentCaptor.forClass(SimpleMailMessage.class);
        verify(mailSender).send(captor.capture());
        return captor.getValue();
    }

    @Test
    void sendsUnderTheAppsNameFromTheRelayAddressNotTheSmtpLogin() {
        new EmailService(mailSender, new FrontendProperties(FRONTEND), "no-reply@mathlms.ro", "Math LMS", "", "relay-login-123")
                .sendVerificationEmail("ana@scoala.ro", "T");

        SimpleMailMessage sent = captureSentMessage();
        assertThat(sent.getFrom()).isEqualTo("Math LMS <no-reply@mathlms.ro>");
        assertThat(sent.getReplyTo()).isNull();
    }

    @Test
    void withoutMailFromKeepsTheSmtpAddressButHidesItBehindTheAppsName() {
        new EmailService(mailSender, new FrontendProperties(FRONTEND), " ", "Math LMS", "", "profesor@gmail.com")
                .sendVerificationEmail("ana@scoala.ro", "T");

        assertThat(captureSentMessage().getFrom()).isEqualTo("Math LMS <profesor@gmail.com>");
    }

    @Test
    void repliesGoWhereTheTeacherWantsWhenSet() {
        new EmailService(mailSender, new FrontendProperties(FRONTEND), "no-reply@mathlms.ro", "Math LMS", "secretariat@scoala.ro", "")
                .sendPasswordResetEmail("ana@scoala.ro", "R");

        assertThat(captureSentMessage().getReplyTo()).isEqualTo("secretariat@scoala.ro");
    }

    @Test
    void encodesADiacriticNameAndFallsBackToTheDefaultAddress() {
        assertThat(EmailService.sender("no-reply@mathlms.ro", "Școala Gimnazială")).startsWith("=?UTF-8?").endsWith(" <no-reply@mathlms.ro>");
        new EmailService(mailSender, new FrontendProperties(FRONTEND), "", "", "", "").sendAccountApprovedEmail("ana@scoala.ro");
        assertThat(captureSentMessage().getFrom()).isEqualTo("no-reply@mathlms.ro");
    }

    @Test
    void verificationEmailCarriesTokenLink() {
        service.sendVerificationEmail("ana@scoala.ro", "TOK123");

        SimpleMailMessage sent = captureSentMessage();
        assertThat(sent.getFrom()).isEqualTo(FROM);
        assertThat(sent.getTo()).containsExactly("ana@scoala.ro");
        assertThat(sent.getText()).contains(FRONTEND + "/verify-email?token=TOK123");
    }

    @Test
    void theConsentRequestNamesTheChildTheClassAndTheParentsLink() {
        service.sendConsentRequest("mama@mail.ro", "Ana Pop", java.util.List.of("Clasa a 8-a A"), "COD9");

        SimpleMailMessage sent = captureSentMessage();
        assertThat(sent.getTo()).containsExactly("mama@mail.ro");
        assertThat(sent.getSubject()).isEqualTo("Contul lui Ana Pop are nevoie de acordul tău");
        assertThat(sent.getText()).contains("Ana Pop (Clasa a 8-a A) are cont", FRONTEND + "/acord-parinte#COD9",
                "nu îți trebuie cont", "răzgândi oricând");
    }

    @Test
    void theConsentConfirmationSaysHowToTakeItBack() {
        service.sendConsentConfirmation("mama@mail.ro", "Ana Pop", "COD9", false);

        assertThat(captureSentMessage().getText()).contains(FRONTEND + "/acord-parinte#COD9",
                FRONTEND + "/confidentialitate", "Dacă nu ai răspuns tu").doesNotContain("profesorul");
    }

    @Test
    void theConsentConfirmationSaysWhenTheTeacherStillHasToConfirm() {
        service.sendConsentConfirmation("mama@mail.ro", "Ana Pop", "COD9", true);

        assertThat(captureSentMessage().getText()).contains("Contul se deschide după ce profesorul confirmă că ai răspuns tu.");
    }

    @Test
    void theConsentWithdrawalSaysTheAccountIsStoppedAndCarriesTheSameLink() {
        service.sendConsentWithdrawn("mama@mail.ro", "Ana Pop", "COD9");

        SimpleMailMessage sent = captureSentMessage();
        assertThat(sent.getTo()).containsExactly("mama@mail.ro");
        assertThat(sent.getSubject()).isEqualTo("Ana Pop a retras acordul pentru cont");
        assertThat(sent.getText()).contains("contul e oprit", FRONTEND + "/acord-parinte#COD9");
    }

    @Test
    void passwordResetEmailCarriesTokenLink() {
        service.sendPasswordResetEmail("ana@scoala.ro", "RESET9");

        SimpleMailMessage sent = captureSentMessage();
        assertThat(sent.getTo()).containsExactly("ana@scoala.ro");
        assertThat(sent.getText()).contains(FRONTEND + "/reset-password?token=RESET9");
    }

    @Test
    void approvedEmailPointsToLogin() {
        service.sendAccountApprovedEmail("ana@scoala.ro");

        SimpleMailMessage sent = captureSentMessage();
        assertThat(sent.getTo()).containsExactly("ana@scoala.ro");
        assertThat(sent.getText()).contains(FRONTEND + "/login");
    }

    @Test
    void assignmentReminderNamesTheQuizTheDeadlineInSchoolTimeAndLinksToIt() {
        // 2026-10-06 10:00 UTC is 13:00 in Bucharest (summer time until the last Sunday of October)
        service.sendAssignmentReminder("ana@scoala.ro", "Ana Pop", "Simulare EN",
                java.time.Instant.parse("2026-10-06T10:00:00Z"), 10L);

        SimpleMailMessage sent = captureSentMessage();
        assertThat(sent.getTo()).containsExactly("ana@scoala.ro");
        assertThat(sent.getSubject()).contains("Simulare EN");
        assertThat(sent.getText()).contains("Ana Pop").contains("Simulare EN")
                .contains("6 octombrie 2026").contains("13:00")
                .contains(FRONTEND + "/quizzes/10/take");
    }

    @Test
    void parentAssignmentReminderNamesTheChildTheQuizTheDeadlineAndLinksToTheChild() {
        service.sendAssignmentReminderToParent("maria@scoala.ro", "Ana Pop", "Simulare EN",
                java.time.Instant.parse("2026-10-06T10:00:00Z"), 2L);

        SimpleMailMessage sent = captureSentMessage();
        assertThat(sent.getTo()).containsExactly("maria@scoala.ro");
        assertThat(sent.getSubject()).contains("Ana Pop").contains("Simulare EN");
        assertThat(sent.getText()).contains("Ana Pop").contains("Simulare EN")
                .contains("6 octombrie 2026").contains("13:00")
                .contains(FRONTEND + "/parent/children/2");
    }

    // --- the security notices: what happened to the account, what to do if it was not you ---

    @Test
    void aChangedPasswordIsToldToTheOwner() {
        service.sendPasswordChangedNotice("ana@scoala.ro");

        assertSecurityNotice("Parola contului tău Math LMS a fost schimbată.");
    }

    @Test
    void turningOffTwoStepSignInIsToldToTheOwner() {
        service.sendTwoFactorDisabledNotice("ana@scoala.ro");

        assertSecurityNotice("Autentificarea în doi pași a fost dezactivată");
    }

    @Test
    void newRecoveryCodesAreToldToTheOwner() {
        service.sendRecoveryCodesRegeneratedNotice("ana@scoala.ro");

        assertSecurityNotice("Codurile vechi nu mai funcționează.");
    }

    @Test
    void aSecurityNoticeThatCannotBeSentDoesNotUndoTheChange() {
        doThrow(new MailSendException("relay down")).when(mailSender).send(any(SimpleMailMessage.class));

        assertThatCode(() -> {
            service.sendPasswordChangedNotice("ana@scoala.ro");
            service.sendTwoFactorDisabledNotice("ana@scoala.ro");
            service.sendRecoveryCodesRegeneratedNotice("ana@scoala.ro");
        }).doesNotThrowAnyException();
        verify(mailSender, times(3)).send(any(SimpleMailMessage.class)); // each was tried
    }

    private void assertSecurityNotice(String what) {
        SimpleMailMessage sent = captureSentMessage();
        assertThat(sent.getTo()).containsExactly("ana@scoala.ro");
        assertThat(sent.getSubject()).isEqualTo("Alertă de securitate Math LMS");
        assertThat(sent.getText()).contains(what).contains("Dacă nu ai făcut tu această schimbare")
                .contains(FRONTEND + "/login");
    }
}
