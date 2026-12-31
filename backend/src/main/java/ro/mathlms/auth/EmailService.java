package ro.mathlms.auth;

import ro.mathlms.common.FrontendProperties;
import jakarta.mail.internet.InternetAddress;
import java.io.UnsupportedEncodingException;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.MailException;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;

/**
 * Sends the transactional emails of the onboarding flow. Verification and reset
 * links point at the frontend, which forwards the embedded token back to the API.
 *
 * <p>The sender is the app, not whoever owns the SMTP account: "Math LMS &lt;MAIL_FROM&gt;", so an email relay
 * (Brevo, Amazon SES, Mailgun…) can send from a no-reply address while the login stays the relay's. With no
 * MAIL_FROM the SMTP login is used (Gmail rewrites any other address to it anyway), still under the app's name.
 * MAIL_REPLY_TO, when set, is where a parent's "Reply" lands; otherwise there is none.
 */
@Service
public class EmailService {

    private static final Logger log = LoggerFactory.getLogger(EmailService.class);
    /** The addresses of a demo class's made-up students (V140). */
    public static final String DEMO_DOMAIN = "@demo.invalid";

    private final JavaMailSender mailSender;
    private final String frontendBaseUrl;
    private final String from;
    private final String replyTo;

    public EmailService(JavaMailSender mailSender,
                        FrontendProperties frontend,
                        @Value("${app.mail.from:}") String fromAddress,
                        @Value("${app.mail.from-name:Math LMS}") String fromName,
                        @Value("${app.mail.reply-to:}") String replyTo,
                        @Value("${spring.mail.username:}") String smtpUser) {
        this.mailSender = mailSender;
        this.frontendBaseUrl = frontend.baseUrl();
        this.from = sender(firstSet(fromAddress, smtpUser, "no-reply@mathlms.ro"), fromName);
        this.replyTo = isBlank(replyTo) ? null : replyTo.trim();
    }

    /** "Math LMS <no-reply@x.ro>", the name encoded so diacritics survive; only the address when there is no name. */
    static String sender(String address, String name) {
        if (isBlank(name)) return address;
        try {
            return new InternetAddress(address, name.trim(), "UTF-8").toString();
        } catch (UnsupportedEncodingException e) {
            throw new IllegalStateException("UTF-8 is always supported", e);
        }
    }

    private static String firstSet(String... values) {
        for (String value : values) {
            if (!isBlank(value)) return value.trim();
        }
        throw new IllegalArgumentException("no value");
    }

    private static boolean isBlank(String value) {
        return value == null || value.isBlank();
    }

    public void sendVerificationEmail(String email, String token) {
        String link = frontendBaseUrl + "/verify-email?token=" + token;
        send(email, "Confirmă-ți contul MathLMS",
                "Salut!\n\n"
                        + "Confirmă-ți adresa de email accesând linkul de mai jos:\n"
                        + link + "\n\n"
                        + "Linkul expiră în 24 de ore. Dacă nu tu ai creat contul, ignoră acest mesaj.");
    }

    public void sendPasswordResetEmail(String email, String token) {
        String link = frontendBaseUrl + "/reset-password?token=" + token;
        send(email, "Resetare parolă MathLMS",
                "Ai cerut resetarea parolei.\n\n"
                        + "Setează o parolă nouă accesând:\n"
                        + link + "\n\n"
                        + "Linkul expiră într-o oră. Dacă nu tu ai cerut resetarea, ignoră acest mesaj.");
    }

    /** Best-effort notice; security state changes must not appear to fail if the mail relay is unavailable. */
    public void sendPasswordChangedNotice(String email) {
        sendSecurityNotice(email, "password-changed",
                "Parola contului tău Math LMS a fost schimbată. Dacă nu ai făcut tu această schimbare, contactează imediat administratorul școlii.");
    }

    public void sendTwoFactorDisabledNotice(String email) {
        sendSecurityNotice(email, "two-factor-disabled",
                "Autentificarea în doi pași a fost dezactivată pentru contul tău Math LMS. Dacă nu ai făcut tu această schimbare, contactează imediat administratorul școlii.");
    }

    public void sendRecoveryCodesRegeneratedNotice(String email) {
        sendSecurityNotice(email, "recovery-codes-regenerated",
                "Codurile de recuperare pentru contul tău Math LMS au fost regenerate. Codurile vechi nu mai funcționează. Dacă nu ai făcut tu această schimbare, contactează imediat administratorul școlii.");
    }

    private void sendSecurityNotice(String email, String event, String body) {
        try {
            send(email, "Alertă de securitate Math LMS", body + "\n\nAutentifică-te aici: " + frontendBaseUrl + "/login");
        } catch (MailException e) {
            // Do not log the recipient, token, message body, or transport exception (which may contain PII).
            log.warn("Could not deliver security notification: {}", event);
        }
    }

    public void sendErasureConfirmationEmail(String email, String token) {
        String link = frontendBaseUrl + "/erase-account?token=" + token;
        send(email, "Confirmă ștergerea contului MathLMS",
                "Ai cerut ștergerea definitivă a contului tău.\n\n"
                        + "Confirmă accesând linkul de mai jos. Datele tale personale vor fi șterse,\n"
                        + "iar notele vor fi păstrate anonimizat:\n"
                        + link + "\n\n"
                        + "Linkul expiră în 30 de minute. Dacă nu tu ai cerut ștergerea, ignoră acest mesaj\n"
                        + "și schimbă-ți parola — cineva ar putea avea acces la contul tău.");
    }

    public void sendAccountApprovedEmail(String email) {
        send(email, "Contul tău MathLMS a fost aprobat",
                "Contul tău a fost aprobat de profesor.\n\n"
                        + "Te poți autentifica aici:\n"
                        + frontendBaseUrl + "/login");
    }

    public void sendResultReadyToStudent(String email, String studentName, String quizTitle,
                                         int score, int maxScore, Long attemptId) {
        send(email, "Rezultatul testului „" + quizTitle + "” este gata",
                "Salut, " + studentName + "!\n\n"
                        + "Profesorul ți-a corectat testul „" + quizTitle + "”.\n"
                        + "Nota ta: " + score + " / " + maxScore + " puncte" + percent(score, maxScore) + ".\n\n"
                        + "Vezi rezolvarea și baremul aici:\n"
                        + frontendBaseUrl + "/quizzes/attempts/" + attemptId + "/result");
    }

    public void sendResultReadyToParent(String email, String studentName, String quizTitle,
                                        int score, int maxScore, Long studentId, Long attemptId) {
        send(email, "Rezultatul lui " + studentName + " la „" + quizTitle + "” este gata",
                "Bună!\n\n"
                        + "Testul „" + quizTitle + "” al lui " + studentName + " a fost corectat.\n"
                        + "Nota: " + score + " / " + maxScore + " puncte" + percent(score, maxScore) + ".\n\n"
                        + "Vezi detaliile aici:\n"
                        + frontendBaseUrl + "/parent/children/" + studentId + "/attempts/" + attemptId);
    }

    /** The school's time zone: deadlines are shown in the teacher's and students' local time, not in UTC. */
    private static final java.time.ZoneId SCHOOL_ZONE = java.time.ZoneId.of("Europe/Bucharest");
    private static final java.time.format.DateTimeFormatter DUE_FORMAT =
            java.time.format.DateTimeFormatter.ofPattern("d MMMM yyyy 'la' HH:mm", java.util.Locale.forLanguageTag("ro"));

    public void sendAssignmentReminder(String email, String studentName, String quizTitle,
                                       java.time.Instant dueAt, Long quizId) {
        send(email, "Temă de făcut: „" + quizTitle + "”",
                "Salut, " + studentName + "!\n\n"
                        + "Tema „" + quizTitle + "” are termen " + DUE_FORMAT.format(dueAt.atZone(SCHOOL_ZONE)) + ".\n"
                        + "Nu ai predat-o încă. O poți face aici:\n"
                        + frontendBaseUrl + "/quizzes/" + quizId + "/take");
    }

    /** The parent's copy: the child has not handed in yet; the link opens the child's page (homework + results). */
    public void sendAssignmentReminderToParent(String email, String studentName, String quizTitle,
                                               java.time.Instant dueAt, Long studentId) {
        send(email, studentName + " are de predat tema „" + quizTitle + "”",
                "Bună!\n\n"
                        + studentName + " are tema „" + quizTitle + "” cu termen "
                        + DUE_FORMAT.format(dueAt.atZone(SCHOOL_ZONE)) + ".\n"
                        + "Nu a predat-o încă. Temele și rezultatele copilului sunt aici:\n"
                        + frontendBaseUrl + "/parent/children/" + studentId);
    }

    /** The GDPR archive is ready: a single-use link, valid as long as the archive is kept. */
    public void sendGdprExportReadyEmail(String email, String token, long validDays) {
        String link = frontendBaseUrl + "/api/public/gdpr/export/download?token=" + token;
        send(email, "Datele tale din MathLMS sunt gata",
                "Bună!\n\n"
                        + "Arhiva cu datele tale (profil, clase, teste, note, comentarii, poze) e gata. Descarc-o de aici:\n"
                        + link + "\n\n"
                        + "Linkul merge o singură dată și expiră în " + validDays + " zile. Dacă ai nevoie de el din nou,\n"
                        + "cere-l din „Contul meu” → „Datele tale”. Dacă nu tu ai cerut arhiva, schimbă-ți parola.");
    }

    /** To a parent: a student under 16 needs their agreement (V127). The link answers it, without an account. */
    public void sendConsentRequest(String email, String studentName, List<String> classNames, String code) {
        String where = classNames.isEmpty() ? "" : " (" + String.join(", ", classNames) + ")";
        send(email, "Contul lui " + studentName + " are nevoie de acordul tău",
                "Bună!\n\n"
                        + studentName + where + " are cont în Math LMS, aplicația în care elevii își fac testele și temele\n"
                        + "la matematică. Sub 16 ani, contul poate fi folosit doar cu acordul unui părinte sau al tutorelui legal.\n\n"
                        + "Vezi pe scurt ce date păstrăm și răspunde aici (nu îți trebuie cont):\n"
                        + consentLink(code) + "\n\n"
                        + "Până răspunzi, contul e oprit. Cu același link te poți răzgândi oricând, deci păstrează emailul.\n"
                        + "Dacă nu ești părintele sau tutorele legal al copilului, ignoră acest mesaj.");
    }

    /** To the parent who agreed from the email: what was noted, and the way back; {@code toConfirm}: a teacher opens the account. */
    public void sendConsentConfirmation(String email, String studentName, String code, boolean toConfirm) {
        send(email, "Am notat acordul tău pentru contul lui " + studentName,
                "Bună!\n\n"
                        + "Ai fost de acord ca " + studentName + " să folosească Math LMS.\n"
                        + (toConfirm ? "Contul se deschide după ce profesorul confirmă că ai răspuns tu.\n\n" : "\n")
                        + "Vezi răspunsul sau răzgândește-te oricând, aici:\n"
                        + consentLink(code) + "\n\n"
                        + "Ce date păstrăm și cine le vede: " + frontendBaseUrl + "/confidentialitate\n\n"
                        + "Dacă nu ai răspuns tu, deschide linkul și alege „Nu sunt de acord”.");
    }

    /** To the parent who agreed from the email: the child took the agreement back. The link is the one they already have. */
    public void sendConsentWithdrawn(String email, String studentName, String code) {
        send(email, studentName + " a retras acordul pentru cont",
                "Bună!\n\n"
                        + studentName + " a retras acordul pe care l-ai dat pentru Math LMS, așa că acum contul e oprit.\n"
                        + "Testele și notele nu s-au șters.\n\n"
                        + "Dacă vrei ca " + studentName + " să folosească aplicația din nou, răspunde aici:\n"
                        + consentLink(code) + "\n\n"
                        + "Dacă nu, nu ai nimic de făcut. Tot acolo poți cere și ștergerea datelor.");
    }

    /** To the student whose agreement is complete (a parent's, on paper, or confirmed by the teacher): nobody has to keep checking the waiting page. */
    public void sendConsentGiven(String email, String studentName) {
        send(email, "Contul tău Math LMS e deschis",
                "Salut, " + studentName + "!\n\n"
                        + "Acordul pentru contul tău e în regulă. Poți intra în cont:\n"
                        + frontendBaseUrl + "/");
    }

    /** After "#", which browsers never send: this code does not expire, so it must not end up in the web server's log. */
    private String consentLink(String code) {
        return frontendBaseUrl + "/acord-parinte#" + code;
    }

    /** To every active admin: someone used an admin invite link and waits for approval (never activated by the link). */
    public void sendAdminAlertNewPendingAdmin(String adminEmail, String newUserName, String newUserEmail) {
        send(adminEmail, "Cont nou de profesor/admin de aprobat în MathLMS",
                "Bună!\n\n"
                        + newUserName + " (" + newUserEmail + ") s-a înregistrat printr-un link de invitație pentru "
                        + "profesor/admin.\n"
                        + "Contul NU a fost activat automat: așteaptă aprobarea ta.\n\n"
                        + "Aprobă-l sau respinge-l aici (dacă nu știi cine e, respinge-l și revocă linkul):\n"
                        + frontendBaseUrl + "/admin/students");
    }

    private static String percent(int score, int maxScore) {
        return maxScore == 0 ? "" : " (" + Math.round(score * 100f / maxScore) + "%)";
    }

    /**
     * Monday's "Săptămâna ta": {@code lines} is the summary already in words; the email adds the page's link and the
     * link that stops these emails.
     */
    public void sendWeeklyDigest(String email, String subject, String lines, String pagePath, String unsubscribeToken) {
        send(email, subject, lines + "\n\nTot rezumatul aici:\n" + frontendBaseUrl + pagePath
                + "\n\nNu mai vrei aceste emailuri? " + frontendBaseUrl + "/dezabonare?token=" + unsubscribeToken);
    }

    /** 4.4: a teacher's announcement to the class, as written (LaTeX left as typed: the page shows it properly). */
    public void sendAnnouncement(String email, String className, String authorName, String body) {
        send(email, "Anunț nou · " + className,
                (authorName == null ? "" : authorName + " a scris clasei " + className + ":\n\n") + body
                        + "\n\nVezi anunțurile aici:\n" + frontendBaseUrl + "/anunturi");
    }

    private void send(String to, String subject, String body) {
        if (to.endsWith(DEMO_DOMAIN)) {
            return; // nobody is there; the callers leave these accounts out already, this is the last check
        }
        SimpleMailMessage message = new SimpleMailMessage();
        message.setFrom(from);
        if (replyTo != null) message.setReplyTo(replyTo);
        message.setTo(to);
        message.setSubject(subject);
        message.setText(body);
        mailSender.send(message);
    }
}
