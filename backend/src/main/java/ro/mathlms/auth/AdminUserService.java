package ro.mathlms.auth;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.audit.AuditAction;
import ro.mathlms.audit.AuditEvent;
import ro.mathlms.audit.AuditLog;
import ro.mathlms.outbox.OutboxEventPublisher;
import ro.mathlms.outbox.OutboxEventTypes;
import ro.mathlms.user.AccountStatus;
import ro.mathlms.user.ExtraTime;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.util.List;

/** Admin onboarding actions: list pending accounts, approve/reject, link a parent (decisions are journalled). */
@Service
public class AdminUserService {

    private final UserRepository userRepository;
    private final AuditLog auditLog;
    private final OutboxEventPublisher outbox;

    public AdminUserService(UserRepository userRepository, AuditLog auditLog, OutboxEventPublisher outbox) {
        this.userRepository = userRepository;
        this.auditLog = auditLog;
        this.outbox = outbox;
    }

    /** Accounts that passed email verification and await an admin decision. */
    public List<User> listPending() {
        return userRepository.findByStatus(AccountStatus.PENDING_APPROVAL);
    }

    /**
     * Active accounts holding a given real role — the pool the admin picks from when
     * linking a student to a parent (role=PARENT for the options, role=STUDENT for the rows).
     */
    public List<User> listActiveByRole(Role role) {
        return userRepository.findByStatusAndRoleFetchParent(AccountStatus.ACTIVE, role);
    }

    /** {@link #listActiveByRole} among these accounts only (a teacher's students). */
    public List<User> listActiveByRole(Role role, java.util.Set<Long> ids) {
        return ids.isEmpty() ? List.of() : userRepository.findByStatusAndRoleAndIdInFetchParent(AccountStatus.ACTIVE, role, ids);
    }

    /**
     * Approves a pending account and assigns its real role. The admin may confirm or
     * override the applicant's {@code requestedRole} — this is the anti-fraud gate. The newcomer is told by email
     * (through the outbox, so a mail outage cannot undo the approval).
     */
    @Transactional
    public User approve(Long id, Role role) {
        User user = find(id);
        user.approve(role);
        User saved = userRepository.save(user);
        auditLog.record(AuditEvent.of(AuditAction.ACCOUNT_APPROVED, id, "Cont aprobat").about(saved)
                .details("rol: " + roleName(role)));
        outbox.publish(OutboxEventTypes.ACCOUNT_APPROVED_EMAIL, new AccountApprovedPayload(id));
        return saved;
    }

    /** Rejects a pending account (email/password or Google) without deleting it. */
    @Transactional
    public User reject(Long id) {
        User user = find(id);
        user.reject();
        User saved = userRepository.save(user);
        auditLog.record(AuditEvent.of(AuditAction.ACCOUNT_REJECTED, id, "Cont respins").about(saved));
        return saved;
    }

    /**
     * Links a student account to a parent account (both must hold their real role). The parent the student already has
     * changes nothing and is not journalled again: a second click must not read as a second link.
     */
    @Transactional
    public User linkParent(Long studentId, Long parentId) {
        User student = find(studentId);
        User parent = find(parentId);
        if (student.getParent() != null && student.getParent().getId().equals(parentId)) {
            return student;
        }
        boolean replaced = student.getParent() != null;
        student.linkParent(parent);
        User saved = userRepository.save(student);
        auditLog.record(AuditEvent.of(AuditAction.PARENT_LINKED, studentId, "Părinte legat").about(saved).with(parent)
                .details(replaced ? "a înlocuit părintele de dinainte" : null));
        return saved;
    }

    private static String roleName(Role role) {
        return switch (role) {
            case ADMIN -> "administrator";
            case TEACHER -> "profesor";
            case STUDENT -> "elev";
            case PARENT -> "părinte";
            case PRINCIPAL -> "director";
        };
    }

    /**
     * Sets a student's extra time on timed tests (see {@link ExtraTime}). It applies to tests they START from now on: a
     * running attempt keeps its deadline. Setting the same value again changes nothing and writes no journal row.
     */
    @Transactional
    public User changeExtraTime(Long studentId, int percent) {
        User student = find(studentId);
        int before = student.getExtraTimePercent();
        student.changeExtraTime(percent); // refuses a non-student and a step that is not allowed
        if (before == percent) {
            return student;
        }
        User saved = userRepository.save(student);
        auditLog.record(AuditEvent.of(AuditAction.EXTRA_TIME_CHANGED, studentId, "Timp suplimentar schimbat").about(saved)
                .details(extraTimeText(before) + " → " + extraTimeText(percent)));
        return saved;
    }

    private static String extraTimeText(int percent) {
        return percent == 0 ? "fără" : "+" + percent + " %";
    }

    private User find(Long id) {
        return userRepository.findById(id)
                .orElseThrow(() -> new UserNotFoundException(id));
    }
}
