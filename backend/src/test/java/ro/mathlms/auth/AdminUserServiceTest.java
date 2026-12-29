package ro.mathlms.auth;

import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import ro.mathlms.audit.AuditAction;
import ro.mathlms.audit.AuditEvent;
import ro.mathlms.audit.AuditLog;
import ro.mathlms.outbox.OutboxEventPublisher;
import ro.mathlms.outbox.OutboxEventTypes;
import ro.mathlms.user.AccountStatus;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class AdminUserServiceTest {

    private final UserRepository userRepository = mock(UserRepository.class);
    private final AuditLog auditLog = mock(AuditLog.class);
    private final OutboxEventPublisher outbox = mock(OutboxEventPublisher.class);
    private final AdminUserService service = new AdminUserService(userRepository, auditLog, outbox);

    @Test
    void listPendingReturnsAccountsAwaitingApproval() {
        User pending = User.registerLocal("ana@example.com", "Ana Pop", "hash", Role.STUDENT);
        when(userRepository.findByStatus(AccountStatus.PENDING_APPROVAL))
                .thenReturn(List.of(pending));

        List<User> result = service.listPending();

        assertThat(result).containsExactly(pending);
        verify(userRepository).findByStatus(AccountStatus.PENDING_APPROVAL);
    }

    @Test
    void listActiveByRoleReturnsActiveAccountsOfThatRole() {
        User parent = new User("parinte@example.com", "Parinte Pop", Role.PARENT);
        when(userRepository.findByStatusAndRoleFetchParent(AccountStatus.ACTIVE, Role.PARENT))
                .thenReturn(List.of(parent));

        List<User> result = service.listActiveByRole(Role.PARENT);

        assertThat(result).containsExactly(parent);
        verify(userRepository).findByStatusAndRoleFetchParent(AccountStatus.ACTIVE, Role.PARENT);
    }

    @Test
    void approveAssignsTheConfirmedRoleAndActivatesTheAccount() {
        User user = User.registerLocal("dan@example.com", "Dan Ilie", "hash", Role.PARENT);
        user.verifyEmail(); // now PENDING_APPROVAL
        when(userRepository.findById(7L)).thenReturn(Optional.of(user));
        when(userRepository.save(any(User.class))).thenAnswer(i -> i.getArgument(0));

        // Admin overrides the requested PARENT role with the real STUDENT role.
        User result = service.approve(7L, Role.STUDENT);

        assertThat(result.getStatus()).isEqualTo(AccountStatus.ACTIVE);
        assertThat(result.getRole()).isEqualTo(Role.STUDENT);
        verify(userRepository).save(user);
        verify(outbox).publish(OutboxEventTypes.ACCOUNT_APPROVED_EMAIL, new AccountApprovedPayload(7L));
    }

    @Test
    void approveThrowsWhenAccountDoesNotExist() {
        when(userRepository.findById(404L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.approve(404L, Role.STUDENT))
                .isInstanceOf(UserNotFoundException.class);
        verify(userRepository, never()).save(any());
    }

    @Test
    void rejectMovesTheAccountToRejected() {
        User user = User.registerLocal("eva@example.com", "Eva Marin", "hash", Role.STUDENT);
        when(userRepository.findById(3L)).thenReturn(Optional.of(user));
        when(userRepository.save(any(User.class))).thenAnswer(i -> i.getArgument(0));

        User result = service.reject(3L);

        assertThat(result.getStatus()).isEqualTo(AccountStatus.REJECTED);
        verify(userRepository).save(user);
    }

    @Test
    void rejectThrowsWhenAccountDoesNotExist() {
        when(userRepository.findById(404L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.reject(404L))
                .isInstanceOf(UserNotFoundException.class);
        verify(userRepository, never()).save(any());
    }

    @Test
    void linkParentAttachesParentAndSavesTheStudent() {
        User student = new User("copil@example.com", "Copil Pop", Role.STUDENT);
        User parent = new User("parinte@example.com", "Parinte Pop", Role.PARENT);
        when(userRepository.findById(1L)).thenReturn(Optional.of(student));
        when(userRepository.findById(2L)).thenReturn(Optional.of(parent));
        when(userRepository.save(any(User.class))).thenAnswer(i -> i.getArgument(0));

        User result = service.linkParent(1L, 2L);

        assertThat(result.getParent()).isSameAs(parent);
        verify(userRepository).save(student);
    }

    @Test
    void linkingAParentIsJournalledAboutTheStudentWithTheParent() {
        User student = new User("copil@example.com", "Copil Pop", Role.STUDENT);
        User parent = new User("parinte@example.com", "Parinte Pop", Role.PARENT);
        ReflectionTestUtils.setField(student, "id", 1L);
        ReflectionTestUtils.setField(parent, "id", 2L);
        when(userRepository.findById(1L)).thenReturn(Optional.of(student));
        when(userRepository.findById(2L)).thenReturn(Optional.of(parent));
        when(userRepository.save(any(User.class))).thenAnswer(i -> i.getArgument(0));

        service.linkParent(1L, 2L);

        // No names in the row: both people are ids, read back as today's names.
        verify(auditLog).record(new AuditEvent(AuditAction.PARENT_LINKED, 1L, "Părinte legat", null, 1L, 2L));
    }

    @Test
    void linkingTheParentTheStudentAlreadyHasChangesNothingAndIsNotJournalled() {
        User student = new User("copil@example.com", "Copil Pop", Role.STUDENT);
        User parent = new User("parinte@example.com", "Parinte Pop", Role.PARENT);
        ReflectionTestUtils.setField(student, "id", 1L);
        ReflectionTestUtils.setField(parent, "id", 2L);
        student.linkParent(parent);
        when(userRepository.findById(1L)).thenReturn(Optional.of(student));
        when(userRepository.findById(2L)).thenReturn(Optional.of(parent));

        User result = service.linkParent(1L, 2L);

        assertThat(result.getParent()).isSameAs(parent);
        verify(userRepository, never()).save(any());
        verify(auditLog, never()).record(any());
    }

    @Test
    void approvingIsJournalledWithTheRoleGiven() {
        User pending = User.registerLocal("ana@example.com", "Ana Pop", "hash", Role.STUDENT);
        pending.verifyEmail();
        ReflectionTestUtils.setField(pending, "id", 5L);
        when(userRepository.findById(5L)).thenReturn(Optional.of(pending));
        when(userRepository.save(any(User.class))).thenAnswer(i -> i.getArgument(0));

        service.approve(5L, Role.PARENT);

        verify(auditLog).record(new AuditEvent(AuditAction.ACCOUNT_APPROVED, 5L, "Cont aprobat", "rol: părinte", 5L, null));
    }

    @Test
    void linkParentThrowsWhenStudentDoesNotExist() {
        when(userRepository.findById(1L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.linkParent(1L, 2L))
                .isInstanceOf(UserNotFoundException.class);
        verify(userRepository, never()).save(any());
    }

    @Test
    void linkParentThrowsWhenParentDoesNotExist() {
        User student = new User("copil@example.com", "Copil Pop", Role.STUDENT);
        when(userRepository.findById(1L)).thenReturn(Optional.of(student));
        when(userRepository.findById(2L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.linkParent(1L, 2L))
                .isInstanceOf(UserNotFoundException.class);
        verify(userRepository, never()).save(any());
    }
}
