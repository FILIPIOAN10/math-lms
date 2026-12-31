package ro.mathlms.consent;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.audit.AuditAction;
import ro.mathlms.audit.AuditEvent;
import ro.mathlms.audit.AuditLog;
import ro.mathlms.auth.UserNotFoundException;
import ro.mathlms.consent.ConsentDtos.ChildConsentDto;
import ro.mathlms.consent.ConsentDtos.LinkAnswerRequest;
import ro.mathlms.consent.ConsentDtos.MyConsentDto;
import ro.mathlms.consent.ConsentDtos.ParentAnswer;
import ro.mathlms.consent.ConsentDtos.ParentRequestDto;
import ro.mathlms.consent.ConsentDtos.SeenAnswer;
import ro.mathlms.consent.ConsentDtos.StudentConsentDto;
import ro.mathlms.consent.ConsentEmailPayload.Kind;
import ro.mathlms.content.ContentNotFoundException;
import ro.mathlms.notification.NotificationService;
import ro.mathlms.notification.NotificationType;
import ro.mathlms.outbox.OutboxEventPublisher;
import ro.mathlms.outbox.OutboxEventTypes;
import ro.mathlms.user.AccountStatus;
import ro.mathlms.user.ConsentPolicy;
import ro.mathlms.user.ConsentState;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Comparator;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * The agreement a student's account needs (V127). Under 16 a parent gives it: from the link in an email, from their own
 * account, or on paper to the teacher. From 16 the student gives it. The app cannot check an age, nor whose address a
 * student types as a parent's, so a "yes" that rests on the student's word alone opens the account only after a teacher
 * confirms it; a "no" counts at once. Once a parent was asked or answered, saying "16" is no longer a way around them:
 * the teacher has the student asked again. Whoever agreed can take it back as easily. So can the student, but a
 * parent's agreement taken back is again a parent's to give.
 *
 * <p>Every change holds the student's row ({@link UserRepository#lockById}), so two answers at once cannot mix.
 */
@Service
public class ConsentService {

    /** What the journal's rows are about; the student is named beside it, never in it. */
    private static final String LABEL = "Acordul pentru cont";
    private static final String AWAITS_TEACHER = "; așteaptă confirmarea profesorului";

    private final UserRepository users;
    private final StudentConsentRepository consents;
    private final StudentClasses classes;
    private final NotificationService notifications;
    private final OutboxEventPublisher outbox;
    private final AuditLog auditLog;
    private final ConsentPolicy policy;
    private final Clock clock;
    private final SecureRandom random = new SecureRandom();

    public ConsentService(UserRepository users, StudentConsentRepository consents, StudentClasses classes,
                          NotificationService notifications, OutboxEventPublisher outbox, AuditLog auditLog,
                          ConsentPolicy policy, Clock clock) {
        this.users = users;
        this.consents = consents;
        this.classes = classes;
        this.notifications = notifications;
        this.outbox = outbox;
        this.auditLog = auditLog;
        this.policy = policy;
        this.clock = clock;
    }

    // ---------------------------------------------------------------- the student

    @Transactional(readOnly = true)
    public MyConsentDto mine(String email) {
        User student = student(idOf(email));
        StudentConsent consent = consents.findById(student.getId()).orElse(null);
        User parent = linkedParent(student);
        return new MyConsentDto(student.getConsentState(), parent == null ? null : parent.getFullName(),
                consent == null ? null : consent.getParentEmail(), consent == null ? null : consent.getSentAt(),
                consent == null ? null : consent.getAnsweredBy(), consent == null ? null : consent.getAnsweredAt(),
                student.isAiConsent());
    }

    /**
     * The student says they are 16 or older and agrees for themselves; a teacher confirms it. Their linked parent is told
     * too, in case that is not so.
     */
    @Transactional
    public void agreeOwn(String email, boolean ai) {
        User student = locked(idOf(email));
        switch (student.getConsentState()) {
            case NOT_ASKED -> { }
            case GIVEN -> throw ConsentException.conflict("Acordul pentru contul tău e dat deja.");
            case TO_CONFIRM -> throw toBeConfirmed();
            case WAITING, REFUSED, WITHDRAWN -> throw ConsentException.conflict("Pentru contul tău răspunde un părinte."
                    + " Dacă ai împlinit 16 ani, spune-i profesorului tău: te poate întreba aplicația din nou.");
        }
        student.changeConsent(ConsentState.TO_CONFIRM, ai);
        StudentConsent consent = consentOf(student);
        consent.answer(AnsweredBy.STUDENT, null, PrivacyProperties.NOTICE_VERSION, student.getId(), now());
        consents.save(consent);
        auditLog.record(event(AuditAction.CONSENT_GIVEN, student, "dat de elev, care spune că a împlinit 16 ani" + AWAITS_TEACHER));
        tellTeachersToConfirm(student, "Spune că a împlinit 16 ani.");
        User parent = linkedParent(student);
        if (parent != null) {
            notifications.notify(parent, NotificationType.CONSENT, student.getFullName() + " a spus că are 16 ani",
                    "De la 16 ani își dă singur acordul pentru cont. Dacă nu e așa, răspunde tu.", "/account");
        }
    }

    /** Under 16: the request goes to the linked parent, or to the address the student gives (none: the last one). */
    @Transactional
    public void askParent(String email, String parentEmail) {
        User student = locked(idOf(email));
        switch (student.getConsentState()) {
            case NOT_ASKED, WAITING -> send(student, parentEmail, false);
            case GIVEN -> throw ConsentException.conflict("Acordul pentru contul tău e dat deja.");
            case TO_CONFIRM -> throw toBeConfirmed();
            // A parent has answered: not another one now, at an address the student types.
            case REFUSED, WITHDRAWN -> throw ConsentException.conflict("Contul tău e oprit. Părintele tău poate răspunde"
                    + " din nou din același email, din contul lui sau îi poate spune profesorului tău.");
        }
    }

    /**
     * The student takes the agreement back, whoever gave it: the account stops. Their own they may give again. A parent's
     * answer stays on record, with their link, and the parent is told: they are the one to open the account again.
     */
    @Transactional
    public void withdrawOwn(String email) {
        User student = locked(idOf(email));
        if (student.getConsentState() != ConsentState.GIVEN) {
            return;
        }
        StudentConsent consent = consentOf(student);
        if (consent.getAnsweredBy() == AnsweredBy.STUDENT) {
            startOver(student);
        } else {
            student.changeConsent(ConsentState.WITHDRAWN, false);
            notifications.notify(linkedParent(student), NotificationType.CONSENT,
                    student.getFullName() + " a retras acordul pentru cont",
                    "Contul e oprit. Ca să-l folosească din nou, e nevoie iar de acordul tău.", "/");
            if (consent.getAnsweredBy() == AnsweredBy.PARENT_EMAIL) {
                email(student, Kind.WITHDRAWN, consent.getAnsweredAt());
            }
        }
        auditLog.record(event(AuditAction.CONSENT_WITHDRAWN, student, "retras de elev"));
        notifications.notifyMany(classes.teachersOf(student.getId()), NotificationType.CONSENT,
                student.getFullName() + " și-a retras acordul", "Contul e oprit până la un acord nou.", "/admin/students");
    }

    /** The separate agreement for the AI: anyone may take it back; only who agreed for the account may give it. */
    @Transactional
    public void changeAi(String email, boolean allowed) {
        User student = locked(idOf(email));
        StudentConsent consent = consentOf(student);
        if (student.getConsentState() != ConsentState.GIVEN || student.isAiConsent() == allowed) {
            return;
        }
        if (allowed && consent.getAnsweredBy() != AnsweredBy.STUDENT) {
            throw ConsentException.conflict("Pentru tine răspunde un părinte: doar el poate fi de acord cu funcțiile AI.");
        }
        student.changeConsent(ConsentState.GIVEN, allowed);
        auditLog.record(event(AuditAction.CONSENT_AI_CHANGED, student, allowed ? "de acord, dat de elev" : "retras de elev"));
    }

    // ---------------------------------------------------------------- the parent

    @Transactional(readOnly = true)
    public ParentRequestDto byLink(String code) {
        StudentConsent consent = consents.findByLinkCode(code).orElseThrow(ConsentException::deadLink);
        return parentView(student(consent.getStudentId()), consent);
    }

    /** A parent answers from the email; the same link changes the answer later. */
    @Transactional
    public ParentRequestDto answerByLink(LinkAnswerRequest request) {
        User student = locked(consents.findStudentIdByLinkCode(request.code()).orElseThrow(ConsentException::deadLink));
        // Read under the lock: the address, and with it the link, may have been changed meanwhile.
        StudentConsent consent = consents.findByLinkCode(request.code()).orElseThrow(ConsentException::deadLink);
        String name = request.parentName() == null ? "" : request.parentName().strip();
        if (request.agree() && name.length() < 3) {
            throw ConsentException.invalid("Scrie-ți numele și prenumele.");
        }
        answer(student, consent, request.answer(), AnsweredBy.PARENT_EMAIL, name.isEmpty() ? null : name, null);
        return parentView(student, consent);
    }

    /** Nobody is listed, here and for the teacher, while this installation does not ask for the agreement. */
    @Transactional(readOnly = true)
    public List<ChildConsentDto> children(String parentEmail) {
        if (!policy.required()) {
            return List.of();
        }
        List<User> children = users.findByParentIdOrderByFullName(idOf(parentEmail)).stream()
                .filter(ConsentService::isActiveStudent).toList();
        Map<Long, StudentConsent> rows = rows(children);
        return children.stream().map(child -> {
            StudentConsent consent = rows.get(child.getId());
            return new ChildConsentDto(child.getId(), child.getFullName(), child.getConsentState(),
                    consent == null ? null : consent.getAnsweredBy(), consent == null ? null : consent.getAnsweredAt(),
                    child.isAiConsent());
        }).toList();
    }

    /** The linked parent answers from their account, asked or not. */
    @Transactional
    public void answerByAccount(String parentEmail, Long studentId, ParentAnswer answer) {
        User parent = users.findByEmail(parentEmail).orElseThrow(() -> new UserNotFoundException("No account for " + parentEmail));
        User student = locked(studentId);
        if (student.getParent() == null || !student.getParent().getId().equals(parent.getId())) {
            throw new ContentNotFoundException("User", studentId);
        }
        answer(student, consentOf(student), answer, AnsweredBy.PARENT_ACCOUNT, parent.getFullName(), parent);
    }

    private void answer(User student, StudentConsent consent, ParentAnswer answer, AnsweredBy by, String parentName, User account) {
        // A parent who says the child is under 16 is believed over the child; without that, the child's own answer stays.
        boolean overStudent = consent.getAnsweredBy() == AnsweredBy.STUDENT;
        if ((answer.agree() || overStudent) && !answer.guardian()) {
            throw ConsentException.invalid("Bifează că ești părintele sau tutorele legal al copilului și că el nu a împlinit 16 ani.");
        }
        if (!answer.agree() && student.getConsentState() == ConsentState.REFUSED
                && (!answer.erase() || consent.getErasureRequestedAt() != null)) {
            return; // said already: nobody is told twice
        }
        ConsentState before = student.getConsentState();
        boolean known = by == AnsweredBy.PARENT_ACCOUNT || consent.isAddressConfirmed();
        if (answer.agree() && !known && before == ConsentState.GIVEN) {
            // Agreed on paper or from an account since: an address nobody confirmed changes nothing about that.
            throw ConsentException.conflict("Acordul e dat deja, pe hârtie sau din contul părintelui. Ca să-l schimbi,"
                    + " spune-i profesorului.");
        }
        ConsentState after = !answer.agree() ? ConsentState.REFUSED : known ? ConsentState.GIVEN : ConsentState.TO_CONFIRM;
        student.changeConsent(after, answer.ai());
        consent.answer(by, parentName, PrivacyProperties.NOTICE_VERSION, account == null ? null : account.getId(), now());
        if (!answer.agree() && answer.erase()) {
            consent.requestErasure(now());
        }
        consents.save(consent);
        String how = by == AnsweredBy.PARENT_EMAIL ? "de un părinte, din email" : "de părinte, din contul lui";
        if (answer.agree()) {
            auditLog.recordAs(account, event(AuditAction.CONSENT_GIVEN, student, "dat " + how
                    + (student.isAiConsent() ? ", și pentru funcțiile AI" : "") + (known ? "" : AWAITS_TEACHER)).with(account));
            if (by == AnsweredBy.PARENT_EMAIL) {
                email(student, Kind.CONFIRMATION, consent.getAnsweredAt());
            }
            if (after == ConsentState.GIVEN && before != ConsentState.GIVEN) {
                email(student, Kind.OPENED, consent.getAnsweredAt());
            }
            if (after == ConsentState.TO_CONFIRM && before != ConsentState.TO_CONFIRM) {
                tellTeachersToConfirm(student, "Un părinte a răspuns din email.");
            }
            return;
        }
        auditLog.recordAs(account, event(AuditAction.CONSENT_REFUSED, student, "refuzat sau retras " + how
                + (answer.erase() ? ", cu cererea de a șterge datele" : "")).with(account));
        notifications.notifyMany(classes.teachersOf(student.getId()), NotificationType.CONSENT,
                "Un părinte nu e de acord: " + student.getFullName(), "Contul elevului e oprit.", "/admin/students");
        if (answer.erase()) {
            notifications.notifyMany(classes.admins(), NotificationType.CONSENT,
                    "De șters: datele lui " + student.getFullName(),
                    "Părintele cere ștergerea datelor. Răspunde-i în cel mult o lună.", "/admin/students");
        }
    }

    // ---------------------------------------------------------------- the teacher (the controller checks whose student)

    /** Every active student's agreement, or only these students'. */
    @Transactional(readOnly = true)
    public List<StudentConsentDto> list(Set<Long> onlyThese) {
        if (!policy.required()) {
            return List.of();
        }
        List<User> students = onlyThese == null
                ? users.findByRoleAndStatusAndErasedFalse(Role.STUDENT, AccountStatus.ACTIVE).stream()
                        .filter(ConsentService::isActiveStudent).toList()
                : users.findAllById(onlyThese).stream().filter(ConsentService::isActiveStudent).toList();
        Map<Long, StudentConsent> rows = rows(students);
        return students.stream().map(student -> {
            StudentConsent consent = rows.getOrDefault(student.getId(), new StudentConsent(student.getId()));
            return new StudentConsentDto(student.getId(), student.getConsentState(), consent.getParentEmail(),
                    consent.getSentAt(), consent.getAnsweredBy(), consent.getAnsweredAt(), consent.getParentName(),
                    student.isAiConsent(), consent.getErasureRequestedAt() != null);
        }).toList();
    }

    /** The teacher sends the request: a parent never answered, changed their mind, or the student is not 16. */
    @Transactional
    public void askParentOf(Long studentId, String parentEmail) {
        User student = locked(studentId);
        if (student.getConsentState() == ConsentState.GIVEN && consentOf(student).getAnsweredBy() != AnsweredBy.STUDENT) {
            throw ConsentException.conflict("Părintele a fost deja de acord.");
        }
        send(student, parentEmail, true);
    }

    /**
     * The teacher knows who answered: these accounts open. Each answer is named by its moment, so one given meanwhile, from
     * another address, is not confirmed unseen; one confirmed already is left alone.
     */
    @Transactional
    public void confirm(List<SeenAnswer> answers) {
        answers.stream().sorted(Comparator.comparing(SeenAnswer::studentId)).forEach(seen -> { // as in recordPaper
            User student = locked(seen.studentId());
            StudentConsent consent = consentOf(student);
            boolean same = seen.answeredAt().equals(consent.getAnsweredAt());
            if (same && student.getConsentState() == ConsentState.GIVEN) {
                return;
            }
            if (!same || student.getConsentState() != ConsentState.TO_CONFIRM) {
                throw ConsentException.conflict("Răspunsul pentru " + student.getFullName()
                        + " s-a schimbat între timp. Uită-te din nou, apoi confirmă.");
            }
            student.changeConsent(ConsentState.GIVEN, student.isAiConsent());
            consent.confirm();
            consents.save(consent);
            auditLog.record(event(AuditAction.CONSENT_CONFIRMED, student, consent.getAnsweredBy() == AnsweredBy.STUDENT
                    ? "elevul are 16 ani împliniți" : "un părinte a răspuns din email"));
            email(student, Kind.OPENED, consent.getAnsweredAt());
        });
    }

    /** Agreements the teacher holds on paper; a parent's answer given in the app stays as it is. */
    @Transactional
    public void recordPaper(Set<Long> studentIds, boolean ai, Long teacherId) {
        studentIds.stream().sorted().forEach(id -> { // always in the same order: two teachers at once must not deadlock
            User student = locked(id);
            StudentConsent consent = consentOf(student);
            boolean opens = student.getConsentState() != ConsentState.GIVEN;
            if (!opens && consent.getAnsweredBy() != AnsweredBy.STUDENT) {
                return;
            }
            student.changeConsent(ConsentState.GIVEN, ai);
            consent.answer(AnsweredBy.PAPER, null, PrivacyProperties.NOTICE_VERSION, teacherId, now());
            consents.save(consent);
            auditLog.record(event(AuditAction.CONSENT_GIVEN, student, "pe hârtie" + (ai ? ", și pentru funcțiile AI" : "")));
            if (opens) {
                email(student, Kind.OPENED, consent.getAnsweredAt());
            }
        });
    }

    /** A parent told the teacher they no longer agree. */
    @Transactional
    public void withdrawFor(Long studentId, Long teacherId) {
        User student = locked(studentId);
        StudentConsent consent = consentOf(student);
        student.changeConsent(ConsentState.REFUSED, false);
        consent.answer(AnsweredBy.PAPER, null, PrivacyProperties.NOTICE_VERSION, teacherId, now());
        consents.save(consent);
        auditLog.record(event(AuditAction.CONSENT_REFUSED, student, "retras de părinte, notat de profesor"));
    }

    /**
     * The student is asked from the start, e.g. they turned 16, or the answer waiting for the teacher was not a parent's;
     * then its link is no good any more.
     */
    @Transactional
    public void askAgain(Long studentId) {
        User student = locked(studentId);
        boolean refused = student.getConsentState() == ConsentState.TO_CONFIRM;
        startOver(student);
        auditLog.record(event(AuditAction.CONSENT_WITHDRAWN, student,
                (refused ? "răspunsul nu a fost confirmat; " : "") + "elevul e întrebat din nou"));
    }

    // ---------------------------------------------------------------- helpers

    private void send(User student, String typed, boolean byTeacher) {
        StudentConsent consent = consentOf(student);
        User parent = linkedParent(student);
        String to = parent != null ? parent.getEmail() : address(student, typed, consent);
        // An address the student typed does not become a parent's because the teacher sent the request there once more.
        boolean confirmed = parent != null || byTeacher && !to.equalsIgnoreCase(consent.getParentEmail());
        consent.ask(to, confirmed, newCode(), now());
        consents.save(consent);
        student.changeConsent(ConsentState.WAITING, false);
        email(student, Kind.REQUEST, consent.getSentAt());
        if (parent != null) {
            notifications.notify(parent, NotificationType.CONSENT, student.getFullName() + " are nevoie de acordul tău",
                    "Până răspunzi, contul e oprit. Ia mai puțin de un minut.", "/");
        }
        auditLog.record(event(AuditAction.CONSENT_REQUESTED, student,
                parent != null ? "la părintele legat de elev" : "la adresa dată pentru părinte").with(parent));
    }

    private static String address(User student, String typed, StudentConsent consent) {
        String address = typed == null || typed.isBlank() ? consent.getParentEmail() : typed.strip().toLowerCase(Locale.ROOT);
        if (address == null) {
            throw ConsentException.invalid("Scrie adresa de email a unui părinte.");
        }
        if (address.equalsIgnoreCase(student.getEmail())) {
            throw ConsentException.invalid("Asta e adresa elevului. Scrie-o pe a unui părinte sau a tutorelui legal.");
        }
        return address;
    }

    private void tellTeachersToConfirm(User student, String who) {
        notifications.notifyMany(classes.teachersOf(student.getId()), NotificationType.CONSENT,
                "De confirmat: acordul pentru " + student.getFullName(),
                who + " Contul se deschide după ce confirmi.", "/admin/students");
    }

    private static ConsentException toBeConfirmed() {
        return ConsentException.conflict("Acordul e dat și așteaptă confirmarea profesorului tău. Dacă e o greșeală, spune-i lui.");
    }

    private void startOver(User student) {
        student.changeConsent(ConsentState.NOT_ASKED, false);
        StudentConsent consent = consentOf(student);
        consent.startOver();
        consents.save(consent);
    }

    private void email(User student, Kind kind, Instant at) {
        outbox.publish(OutboxEventTypes.CONSENT_EMAIL, new ConsentEmailPayload(student.getId(), kind, at));
    }

    private static AuditEvent event(AuditAction action, User student, String details) {
        return AuditEvent.of(action, student.getId(), LABEL).about(student).details(details);
    }

    private ParentRequestDto parentView(User student, StudentConsent consent) {
        return new ParentRequestDto(student.getFullName(), classes.namesOf(student.getId()), student.getConsentState(),
                consent.getAnsweredBy(), consent.getAnsweredAt(), student.isAiConsent());
    }

    private Map<Long, StudentConsent> rows(List<User> students) {
        return consents.findAllById(students.stream().map(User::getId).toList()).stream()
                .collect(Collectors.toMap(StudentConsent::getStudentId, Function.identity()));
    }

    private StudentConsent consentOf(User student) {
        return consents.findById(student.getId()).orElseGet(() -> new StudentConsent(student.getId()));
    }

    private static User linkedParent(User student) {
        User parent = student.getParent();
        return parent == null || parent.isErased() ? null : parent;
    }

    /** Whose agreement can be asked or noted: not a made-up student's (V140). */
    private static boolean isActiveStudent(User user) {
        return !user.isDemo() && user.getRole() == Role.STUDENT && user.getStatus() == AccountStatus.ACTIVE && !user.isErased();
    }

    private Long idOf(String email) {
        return users.findIdByEmail(email).orElseThrow(() -> new UserNotFoundException("No account for " + email));
    }

    private User student(Long id) {
        return users.findById(id).filter(ConsentService::isActiveStudent)
                .orElseThrow(() -> new ContentNotFoundException("User", id));
    }

    private User locked(Long id) {
        return users.lockById(id).filter(ConsentService::isActiveStudent)
                .orElseThrow(() -> new ContentNotFoundException("User", id));
    }

    /** To the millisecond: the emails compare it with what the database kept, which has no nanoseconds. */
    private Instant now() {
        return clock.instant().truncatedTo(ChronoUnit.MILLIS);
    }

    /** 20 random bytes: 40 characters nobody guesses, letters and digits only, so no mail app cuts the link short. */
    private String newCode() {
        byte[] bytes = new byte[20];
        random.nextBytes(bytes);
        return HexFormat.of().formatHex(bytes);
    }
}
