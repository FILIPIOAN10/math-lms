package ro.mathlms.gdpr;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.auth.StudentRemoval;
import ro.mathlms.audit.AuditAction;
import ro.mathlms.audit.AuditEvent;
import ro.mathlms.audit.AuditLog;
import ro.mathlms.auth.EmailService;
import ro.mathlms.auth.RefreshTokenService;
import ro.mathlms.auth.TokenPurpose;
import ro.mathlms.auth.TotpRecoveryCodeRepository;
import ro.mathlms.auth.UserNotFoundException;
import ro.mathlms.auth.VerificationTokenService;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.content.SchoolClassRepository;
import ro.mathlms.invite.InviteLinkRepository;
import ro.mathlms.quiz.ItemResponseRepository;
import ro.mathlms.quiz.QuizAttemptRepository;
import ro.mathlms.quiz.QuizRepository;
import ro.mathlms.quiz.ResponsePhotoRepository;
import ro.mathlms.simulation.EnSimulationService;
import ro.mathlms.storage.FileService;
import ro.mathlms.studyplan.EnGoalService;
import ro.mathlms.tutor.StudentTutorService;
import ro.mathlms.messaging.Conversation;
import ro.mathlms.messaging.ConversationRepository;
import ro.mathlms.messaging.MessageRepository;
import ro.mathlms.push.NotificationPreferenceRepository;
import ro.mathlms.push.PushSubscriptionRepository;
import ro.mathlms.user.AccountStatus;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.util.HexFormat;
import java.util.List;

/**
 * GDPR Art. 17 — erasure, two-step. {@link #requestErasure} proves the requester (password for local
 * accounts) and emails a confirmation link; {@link #confirmErasure} proves control of the mailbox and
 * then anonymises the account. Nothing is deleted until the token is spent.
 *
 * <p>The split for this LMS: enrollments and uploaded rezolvare photos are the person's own data and
 * are <strong>deleted</strong>; quiz attempts and grades are <strong>kept, anonymised</strong> —
 * they keep pointing at the now-pseudonymised user row (a tombstone that can never authenticate).
 */
@Service
public class GdprErasureService implements StudentRemoval {

    private static final Logger log = LoggerFactory.getLogger(GdprErasureService.class);
    private static final String PSEUDONYM_NAME = "Utilizator șters";

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final VerificationTokenService tokenService;
    private final EmailService emailService;
    private final EnrollmentRepository enrollmentRepository;
    private final ItemResponseRepository responseRepository;
    private final ResponsePhotoRepository photoRepository;
    private final QuizAttemptRepository attemptRepository;
    private final FileService fileService;
    private final RefreshTokenService refreshTokenService;
    private final String quizPhotosDir;
    private final String messageImagesDir;
    private final InviteLinkRepository inviteLinkRepository;
    private final Clock clock;
    private final SchoolClassRepository schoolClassRepository;
    private final QuizRepository quizRepository;
    private final GdprExportRepository exportRepository;
    private final TotpRecoveryCodeRepository recoveryCodeRepository;
    private final StudentTutorService studentTutor;
    private final AuditLog auditLog;
    private final EnGoalService goalService;
    private final PushSubscriptionRepository pushSubscriptions;
    private final NotificationPreferenceRepository pushPreferences;
    private final ConversationRepository conversations;
    private final MessageRepository messages;
    private final ro.mathlms.formulas.FormulaSheetService formulaSheet;
    private final ro.mathlms.mistakes.MistakeNotebookService mistakeNotebook;
    private final NamedParameterJdbcTemplate jdbc;
    private final ro.mathlms.review.ChapterPracticeLog practiceLog;

    public GdprErasureService(UserRepository userRepository, PasswordEncoder passwordEncoder,
                              VerificationTokenService tokenService, EmailService emailService,
                              EnrollmentRepository enrollmentRepository, ItemResponseRepository responseRepository,
                              ResponsePhotoRepository photoRepository,
                              QuizAttemptRepository attemptRepository, FileService fileService, RefreshTokenService refreshTokenService,
                              @Value("${app.storage.quiz-photos-dir}") String quizPhotosDir,
                              @Value("${app.storage.message-images-dir}") String messageImagesDir,
                              InviteLinkRepository inviteLinkRepository, Clock clock,
                              SchoolClassRepository schoolClassRepository, QuizRepository quizRepository,
                              GdprExportRepository exportRepository, TotpRecoveryCodeRepository recoveryCodeRepository,
                              StudentTutorService studentTutor, AuditLog auditLog, EnGoalService goalService,
                              PushSubscriptionRepository pushSubscriptions,
                              NotificationPreferenceRepository pushPreferences,
                              ConversationRepository conversations, MessageRepository messages,
                              ro.mathlms.formulas.FormulaSheetService formulaSheet,
                              ro.mathlms.mistakes.MistakeNotebookService mistakeNotebook,
                              NamedParameterJdbcTemplate jdbc, ro.mathlms.review.ChapterPracticeLog practiceLog) {
        this.jdbc = jdbc;
        this.practiceLog = practiceLog;
        this.formulaSheet = formulaSheet;
        this.mistakeNotebook = mistakeNotebook;
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.tokenService = tokenService;
        this.emailService = emailService;
        this.enrollmentRepository = enrollmentRepository;
        this.responseRepository = responseRepository;
        this.photoRepository = photoRepository;
        this.attemptRepository = attemptRepository;
        this.fileService = fileService;
        this.refreshTokenService = refreshTokenService;
        this.quizPhotosDir = quizPhotosDir;
        this.messageImagesDir = messageImagesDir;
        this.inviteLinkRepository = inviteLinkRepository;
        this.clock = clock;
        this.schoolClassRepository = schoolClassRepository;
        this.quizRepository = quizRepository;
        this.exportRepository = exportRepository;
        this.recoveryCodeRepository = recoveryCodeRepository;
        this.studentTutor = studentTutor;
        this.auditLog = auditLog;
        this.goalService = goalService;
        this.pushSubscriptions = pushSubscriptions;
        this.pushPreferences = pushPreferences;
        this.conversations = conversations;
        this.messages = messages;
    }

    /**
     * Step 1: verify the requester and email a single-purpose confirmation link. A local account must
     * re-enter its password; a Google-only account (no password) is verified by the emailed link alone.
     */
    public void requestErasure(String email, String rawPassword) {
        User user = userRepository.findByEmail(email)
                .orElseThrow(() -> new UserNotFoundException("No account for " + email));

        checkStaffMayLeave(user);

        if (user.getPassword() != null) {
            if (rawPassword == null || !passwordEncoder.matches(rawPassword, user.getPassword())) {
                throw new BadCredentialsException("Invalid credentials");
            }
        }

        String token = tokenService.generate(user.getEmail(), TokenPurpose.ERASE_ACCOUNT);
        emailService.sendErasureConfirmationEmail(user.getEmail(), token);
    }

    /**
     * Step 2: spend the token and erase. Idempotent — a replayed token (whose email no longer resolves,
     * or whose account is already erased) is a quiet no-op.
     */
    @Transactional
    public void confirmErasure(String token) {
        String email = tokenService.verify(token, TokenPurpose.ERASE_ACCOUNT);
        User user = userRepository.findByEmail(email).orElse(null);
        if (user == null || user.isErased()) {
            return;
        }
        checkStaffMayLeave(user); // again: a class may have been handed to them since the request
        erase(user, email);
    }

    /**
     * An admin removes a student's account from "Elevi și părinți" ("Șterge elevul"): the same anonymisation as the
     * student's own erasure, at once (the admin's confirmed click is the decision, nobody is emailed). Grades stay,
     * without a name, so class averages and statistics do not move. Only a student, and only once: anything else is a
     * 404, so the endpoint never says which ids are staff accounts.
     */
    @Override
    @Transactional
    public void removeStudent(Long studentId) {
        User student = userRepository.findById(studentId)
                .filter(u -> u.getRole() == Role.STUDENT && !u.isErased())
                .orElseThrow(() -> new UserNotFoundException("No student with id " + studentId));
        erase(student, student.getEmail());
        // The row names nobody: the student is linked by id and now shows as "Utilizator șters".
        auditLog.record(AuditEvent.of(AuditAction.STUDENT_REMOVED, studentId, "Elev șters").about(student));
    }

    /** Deletes the person's own data and anonymises the account in place; the caller has checked who may go. */
    private void erase(User user, String email) {
        Long userId = user.getId();

        // Detach the uploaded photos from the retained responses now; the files go only once that is committed, so a
        // rollback never leaves rows pointing at deleted files.
        deleteFilesAfterCommit(photoRepository.findImageKeysByStudentId(userId));
        photoRepository.deleteByStudentId(userId);
        // The teacher's comments are free text about the person and may name them; points and grades stay.
        responseRepository.clearTeacherCommentsByStudentId(userId);
        attemptRepository.clearTeacherCommentsByStudentId(userId);

        // Drop the person's own state; quiz attempts/grades stay, now anonymised via the tombstone.
        enrollmentRepository.deleteByStudentId(userId);
        exportRepository.deleteByUserId(userId); // the archives are a copy of everything about them
        recoveryCodeRepository.deleteByUserId(userId); // a credential like the password (User.erase drops the secret)
        studentTutor.eraseStudent(userId); // the AI box's unanswered questions (their own words) and its day counters
        goalService.eraseStudent(userId); // the EN target, the estimate day by day, the pins (V84), the steps done (V116)
        practiceLog.eraseStudent(userId); // the practice page's answers kept for the plan's ticks (V121)
        pushSubscriptions.deleteAllByUserId(userId);
        pushPreferences.deleteAllByUserId(userId);
        formulaSheet.eraseStudent(userId); // 6.5: their sheet, own formulas and notes
        mistakeNotebook.eraseStudent(userId); // 6.1: the notebook, with their own notes on each mistake
        // The bell's texts name tests and people, badges and goals and digests are the person's own activity (V86-V90):
        // their foreign keys cascade only when the user row goes, and a tombstone keeps it.
        var who = new MapSqlParameterSource("id", userId);
        jdbc.update("delete from notifications where user_id = :id", who);
        jdbc.update("delete from student_badges where student_id = :id", who);
        jdbc.update("delete from daily_goals where student_id = :id", who);
        jdbc.update("delete from weekly_digests where student_id = :id", who);
        // The parents' progress reports are frozen copies naming the student, with the teacher's words about them.
        jdbc.update("delete from progress_reports where student_id = :id", who);
        // 6.3: the simulation tests stay (marks, statistics), but their description names the student. A copy a teacher
        // made of one carries the same words without being a simulation; a namesake's own simulations are left alone.
        jdbc.update("update quizzes set description = :anonymous where description = :named"
                        + " and (not simulation or id in (select quiz_id from quiz_attempts where student_id = :id))",
                who.addValue("named", EnSimulationService.descriptionFor(user.getFullName()))
                        .addValue("anonymous", EnSimulationService.ANONYMOUS_DESCRIPTION));
        List<Conversation> privateConversations = conversations.findAllByParticipantOrSubjectStudent(userId);
        if (!privateConversations.isEmpty()) {
            List<Long> conversationIds = privateConversations.stream().map(Conversation::getId).toList();
            List<String> messageImages = messages.findAllByConversationIdInOrderByCreatedAtAscIdAsc(conversationIds).stream()
                    .flatMap(message -> java.util.Arrays.stream(message.getImages())).distinct().toList();
            conversations.deleteAll(privateConversations); // messages and reads cascade in Postgres
            deleteMessageFilesAfterCommit(messageImages);
        }
        // A parent's children are unlinked (not left on a tombstone, which would also block a new parent link), and a
        // student's unused parent links stop working (nobody may become the parent of an erased account).
        userRepository.unlinkChildrenOf(userId);
        inviteLinkRepository.findOpenForStudent(userId, clock.instant()).forEach(link -> link.revoke(clock.instant()));

        // Revoke every login session before the email changes (sessions are keyed by email).
        refreshTokenService.revokeAll(email);

        // Re-load after the bulk statements cleared the context, then anonymise in place.
        User fresh = userRepository.findById(userId)
                .orElseThrow(() -> new UserNotFoundException("No account with id " + userId));
        String pseudonymEmail = pseudonymEmail(userId);
        fresh.erase(pseudonymEmail, PSEUDONYM_NAME);
        userRepository.save(fresh);

        // Audit names nobody: only the id and the deterministic pseudonym.
        log.info("GDPR erasure completed for userId={} pseudonym={}", userId, pseudonymEmail);
    }

    /**
     * Staff may erase their account too, but never leave the school without anyone to run it or orphan a class: the
     * last active ADMIN cannot leave, and a teacher (or admin) who still owns classes or tests hands them to another
     * teacher first (an ADMIN does that on the Clase page).
     */
    private void checkStaffMayLeave(User user) {
        if (user.getRole() == Role.ADMIN
                && userRepository.findByRoleAndStatusAndErasedFalse(Role.ADMIN, AccountStatus.ACTIVE).size() <= 1) {
            throw new ErasureNotAllowedException("Ești singurul administrator: numește întâi alt administrator, "
                    + "altfel nimeni nu mai poate aproba conturi.");
        }
        if ((user.getRole() == Role.ADMIN || user.getRole() == Role.TEACHER)
                && (schoolClassRepository.existsByTeacherId(user.getId()) || quizRepository.existsByTeacherId(user.getId()))) {
            throw new ErasureNotAllowedException("Mai ai clase sau teste: cere unui administrator să le dea altui profesor, "
                    + "apoi poți șterge contul.");
        }
    }

    /** Quiz photos to delete: listed in this transaction, deleted by GdprFileDeletionJob (nothing on a rollback). */
    private void deleteFilesAfterCommit(List<String> keys) {
        enqueueFileDeletions(quizPhotosDir, keys);
    }

    /** Message pictures live outside the database too: listed the same way. */
    private void deleteMessageFilesAfterCommit(List<String> keys) {
        enqueueFileDeletions(messageImagesDir, keys);
    }

    /**
     * Puts the files on the deletion list in the erasure's own transaction, so none is forgotten if the app stops or a
     * delete fails after the commit: GdprFileDeletionJob retries until each is gone.
     */
    private void enqueueFileDeletions(String path, List<String> keys) {
        for (String key : keys) {
            jdbc.update("INSERT INTO gdpr_file_deletion (storage_path, image_name) VALUES (:path, :name)"
                    + " ON CONFLICT DO NOTHING", new MapSqlParameterSource("path", path).addValue("name", key));
        }
    }

    /** Deterministic, non-reversible handle so retained rows still cluster without revealing who. */
    private static String pseudonymEmail(Long userId) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(("gdpr-erasure:" + userId).getBytes(StandardCharsets.UTF_8));
            return "erased-" + HexFormat.of().formatHex(hash).substring(0, 16) + "@erased.invalid";
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }
}
