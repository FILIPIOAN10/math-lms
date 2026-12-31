package ro.mathlms.gdpr;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.audit.AuditAction;
import ro.mathlms.audit.AuditEvent;
import ro.mathlms.audit.AuditLog;
import ro.mathlms.auth.EmailService;
import ro.mathlms.auth.StudentRemoval;
import ro.mathlms.auth.TokenPurpose;
import ro.mathlms.auth.UserNotFoundException;
import ro.mathlms.auth.VerificationTokenService;
import ro.mathlms.common.Erasure;
import ro.mathlms.common.ErasureStep;
import ro.mathlms.content.SchoolClassRepository;
import ro.mathlms.quiz.QuizRepository;
import ro.mathlms.user.AccountStatus;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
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
 * What each module deletes is its own {@link ErasureStep}; a new module with personal data adds one.
 */
@Service
public class GdprErasureService implements StudentRemoval {

    private static final Logger log = LoggerFactory.getLogger(GdprErasureService.class);
    private static final String PSEUDONYM_NAME = "Utilizator șters";

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final VerificationTokenService tokenService;
    private final EmailService emailService;
    private final SchoolClassRepository schoolClassRepository;
    private final QuizRepository quizRepository;
    private final GdprExportRepository exportRepository;
    private final AuditLog auditLog;
    private final NamedParameterJdbcTemplate jdbc;
    private final List<ErasureStep> steps;

    public GdprErasureService(UserRepository userRepository, PasswordEncoder passwordEncoder,
                              VerificationTokenService tokenService, EmailService emailService,
                              SchoolClassRepository schoolClassRepository, QuizRepository quizRepository,
                              GdprExportRepository exportRepository, AuditLog auditLog, NamedParameterJdbcTemplate jdbc,
                              List<ErasureStep> steps) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.tokenService = tokenService;
        this.emailService = emailService;
        this.schoolClassRepository = schoolClassRepository;
        this.quizRepository = quizRepository;
        this.exportRepository = exportRepository;
        this.auditLog = auditLog;
        this.jdbc = jdbc;
        this.steps = List.copyOf(steps); // Spring hands them over in @Order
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
        if (student.isDemo()) {
            throw new ErasureNotAllowedException("Elevul e inventat, din clasa de probă: se șterge odată cu ea.");
        }
        erase(student, student.getEmail());
        // The row names nobody: the student is linked by id and now shows as "Utilizator șters".
        auditLog.record(AuditEvent.of(AuditAction.STUDENT_REMOVED, studentId, "Elev șters").about(student));
    }

    /**
     * A made-up student of a demo class goes entirely: nobody's grade is kept, so no tombstone is left either. Their
     * papers are deleted first, by the caller ({@code DemoClassService}).
     */
    @Transactional
    public void removeDemoStudent(Long studentId) {
        User student = userRepository.findById(studentId).filter(User::isDemo)
                .orElseThrow(() -> new UserNotFoundException("No demo student with id " + studentId));
        deleteOwnData(student, student.getEmail());
        userRepository.flush(); // what the steps changed on the account is written before the row goes, not after
        var id = new MapSqlParameterSource("id", studentId);
        jdbc.update("DELETE FROM review_answers WHERE student_id = :id", id);
        jdbc.update("DELETE FROM users WHERE id = :id AND demo", id);
    }

    private void deleteOwnData(User user, String email) {
        exportRepository.deleteByUserId(user.getId()); // the archives are a copy of everything about them
        Account account = new Account(user.getId(), email, user.getFullName(), jdbc);
        steps.forEach(step -> step.erase(account));
    }

    /** Deletes the person's own data and anonymises the account in place; the caller has checked who may go. */
    private void erase(User user, String email) {
        Long userId = user.getId();
        deleteOwnData(user, email);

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

    /** What each step is told about the account, read before any of them runs. */
    private record Account(long userId, String email, String fullName, NamedParameterJdbcTemplate jdbc)
            implements Erasure {

        /**
         * The files go on the deletion list in the erasure's own transaction, so none is forgotten if the app stops or a
         * delete fails after the commit: GdprFileDeletionJob retries until each is gone.
         */
        @Override
        public void deleteFilesAfterCommit(String storageDir, List<String> names) {
            for (String name : names) {
                jdbc.update("INSERT INTO gdpr_file_deletion (storage_path, image_name) VALUES (:path, :name)"
                        + " ON CONFLICT DO NOTHING",
                        new MapSqlParameterSource("path", storageDir).addValue("name", name));
            }
        }
    }
}
