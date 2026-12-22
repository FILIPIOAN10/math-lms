package ro.mathlms.gdpr;

import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;
import ro.mathlms.audit.AuditLog;
import ro.mathlms.auth.EmailService;
import ro.mathlms.auth.TokenPurpose;
import ro.mathlms.auth.VerificationTokenService;
import ro.mathlms.common.ErasureStep;
import ro.mathlms.content.SchoolClassRepository;
import ro.mathlms.quiz.QuizRepository;
import ro.mathlms.user.AccountStatus;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Who may erase themselves (the last admin may not; staff hand over their classes first), how the modules' steps run and
 * how the files they name go (listed in the erasure's transaction for GdprFileDeletionJob). Plain mocks: the rules depend
 * on counts a shared test database cannot pin down. What each step deletes is tested with its module.
 */
class GdprErasureRulesTest {

    private final UserRepository users = mock(UserRepository.class);
    private final PasswordEncoder encoder = mock(PasswordEncoder.class);
    private final VerificationTokenService tokens = mock(VerificationTokenService.class);
    private final SchoolClassRepository classes = mock(SchoolClassRepository.class);
    private final QuizRepository quizzes = mock(QuizRepository.class);
    private final NamedParameterJdbcTemplate jdbc = mock(NamedParameterJdbcTemplate.class);

    private final GdprErasureService service = service(List.of());

    private GdprErasureService service(List<ErasureStep> steps) {
        return new GdprErasureService(users, encoder, tokens, mock(EmailService.class), classes, quizzes,
                mock(GdprExportRepository.class), mock(AuditLog.class), jdbc, steps);
    }

    private User account(long id, Role role) {
        User user = User.registerLocal("u" + id + "@scoala.ro", "Nume", "HASH", role);
        user.verifyEmail();
        user.approve(role);
        ReflectionTestUtils.setField(user, "id", id);
        when(users.findByEmail(user.getEmail())).thenReturn(Optional.of(user));
        when(users.findById(id)).thenReturn(Optional.of(user));
        when(encoder.matches("parola", "HASH")).thenReturn(true);
        return user;
    }

    @Test
    void theLastAdminCannotLeave() {
        User admin = account(1, Role.ADMIN);
        when(users.findByRoleAndStatusAndErasedFalse(Role.ADMIN, AccountStatus.ACTIVE)).thenReturn(List.of(admin));

        assertThatThrownBy(() -> service.requestErasure(admin.getEmail(), "parola"))
                .isInstanceOf(ErasureNotAllowedException.class).hasMessageContaining("singurul administrator");
    }

    @Test
    void anAdminWithAColleagueAndNothingOwnedMayLeave() {
        User admin = account(1, Role.ADMIN);
        User colleague = account(2, Role.ADMIN);
        when(users.findByRoleAndStatusAndErasedFalse(Role.ADMIN, AccountStatus.ACTIVE)).thenReturn(List.of(admin, colleague));

        assertThatCode(() -> service.requestErasure(admin.getEmail(), "parola")).doesNotThrowAnyException();
    }

    @Test
    void aTeacherWhoStillOwnsAClassHandsItOverFirst() {
        User teacher = account(3, Role.TEACHER);
        when(classes.existsByTeacherId(3L)).thenReturn(true);

        assertThatThrownBy(() -> service.requestErasure(teacher.getEmail(), "parola"))
                .isInstanceOf(ErasureNotAllowedException.class).hasMessageContaining("clase sau teste");

        when(classes.existsByTeacherId(3L)).thenReturn(false);
        when(quizzes.existsByTeacherId(3L)).thenReturn(true);
        assertThatThrownBy(() -> service.requestErasure(teacher.getEmail(), "parola"))
                .isInstanceOf(ErasureNotAllowedException.class);
    }

    @Test
    void theStepsRunInOrderWithTheAccountAsItWasAndBeforeItIsAnonymised() {
        User student = account(4, Role.STUDENT);
        when(tokens.verify("t", TokenPurpose.ERASE_ACCOUNT)).thenReturn(student.getEmail());
        List<String> ran = new ArrayList<>();
        ErasureStep first = erasure -> ran.add("first " + erasure.fullName() + " " + erasure.email() + " "
                + student.isErased());
        ErasureStep second = erasure -> ran.add("second " + erasure.userId());

        service(List.of(first, second)).confirmErasure("t");

        assertThat(ran).containsExactly("first Nume u4@scoala.ro false", "second 4");
        assertThat(student.isErased()).isTrue();
        verify(users).save(student);
    }

    @Test
    void theFilesAStepNamesAreListedForDeletionInTheErasureTransaction() {
        User student = account(4, Role.STUDENT);
        when(tokens.verify("t", TokenPurpose.ERASE_ACCOUNT)).thenReturn(student.getEmail());

        service(List.of(erasure -> erasure.deleteFilesAfterCommit("quiz-photos", List.of("a.jpg", "b.jpg"))))
                .confirmErasure("t");

        // a rollback takes the list back with the erasure; after the commit GdprFileDeletionJob deletes them
        ArgumentCaptor<MapSqlParameterSource> params = ArgumentCaptor.forClass(MapSqlParameterSource.class);
        verify(jdbc, org.mockito.Mockito.times(2)).update(
                org.mockito.ArgumentMatchers.startsWith("INSERT INTO gdpr_file_deletion"), params.capture());
        assertThat(params.getAllValues()).extracting(p -> p.getValue("path") + "/" + p.getValue("name"))
                .containsExactly("quiz-photos/a.jpg", "quiz-photos/b.jpg");
    }
}
