package ro.mathlms.gdpr;

import ro.mathlms.storage.StorageProperties;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import ro.mathlms.auth.EmailService;
import ro.mathlms.auth.RefreshTokenService;
import ro.mathlms.auth.TokenPurpose;
import ro.mathlms.auth.VerificationTokenService;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.content.SchoolClassRepository;
import ro.mathlms.invite.InviteLinkRepository;
import ro.mathlms.quiz.ItemResponseRepository;
import ro.mathlms.quiz.QuizAttemptRepository;
import ro.mathlms.quiz.QuizRepository;
import ro.mathlms.quiz.ResponsePhotoRepository;
import ro.mathlms.storage.FileService;
import ro.mathlms.user.AccountStatus;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import org.mockito.ArgumentCaptor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;

import java.time.Clock;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.atLeast;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Who may erase themselves (the last admin may not; staff hand over their classes first) and how the photo files go
 * (listed in the erasure's transaction for GdprFileDeletionJob). Plain mocks: the rules depend on counts a shared test database cannot pin down.
 */
class GdprErasureRulesTest {

    private final UserRepository users = mock(UserRepository.class);
    private final PasswordEncoder encoder = mock(PasswordEncoder.class);
    private final VerificationTokenService tokens = mock(VerificationTokenService.class);
    private final ResponsePhotoRepository photos = mock(ResponsePhotoRepository.class);
    private final FileService files = mock(FileService.class);
    private final SchoolClassRepository classes = mock(SchoolClassRepository.class);
    private final QuizRepository quizzes = mock(QuizRepository.class);
    private final InviteLinkRepository links = mock(InviteLinkRepository.class);
    private final ro.mathlms.messaging.ConversationRepository conversations = mock(ro.mathlms.messaging.ConversationRepository.class);
    private final ro.mathlms.messaging.MessageRepository messages = mock(ro.mathlms.messaging.MessageRepository.class);
    private final NamedParameterJdbcTemplate jdbc = mock(NamedParameterJdbcTemplate.class);
    private final ro.mathlms.review.ChapterPracticeLog practiceLog = mock(ro.mathlms.review.ChapterPracticeLog.class);

    private final GdprErasureService service = new GdprErasureService(users, encoder, tokens, mock(EmailService.class),
            mock(EnrollmentRepository.class), mock(ItemResponseRepository.class), photos,
            mock(QuizAttemptRepository.class), files, mock(RefreshTokenService.class), new StorageProperties("quiz-photos", null, null, "uploads/messages"),
            links, Clock.systemUTC(), classes, quizzes, mock(GdprExportRepository.class),
            mock(ro.mathlms.auth.TotpRecoveryCodeRepository.class), mock(ro.mathlms.tutor.StudentTutorService.class),
            mock(ro.mathlms.audit.AuditLog.class), mock(ro.mathlms.studyplan.EnGoalService.class),
            mock(ro.mathlms.push.PushSubscriptionRepository.class), mock(ro.mathlms.push.NotificationPreferenceRepository.class),
            conversations, messages,
            mock(ro.mathlms.formulas.FormulaSheetService.class), mock(ro.mathlms.mistakes.MistakeNotebookService.class),
            jdbc, practiceLog);

    @AfterEach
    void clearSynchronization() {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.clearSynchronization();
        }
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

    /** The photo files to delete, as the erasure lists them for GdprFileDeletionJob: folder -> file names. */
    private List<String> listedForDeletion(String folder) {
        ArgumentCaptor<MapSqlParameterSource> params = ArgumentCaptor.forClass(MapSqlParameterSource.class);
        verify(jdbc, atLeast(0)).update(org.mockito.ArgumentMatchers.startsWith("INSERT INTO gdpr_file_deletion"),
                params.capture());
        return params.getAllValues().stream().filter(p -> folder.equals(p.getValue("path")))
                .map(p -> (String) p.getValue("name")).toList();
    }

    @Test
    void photoFilesAreListedForDeletionInTheErasureTransactionNotDeletedThere() throws Exception {
        User student = account(4, Role.STUDENT);
        when(tokens.verify("t", TokenPurpose.ERASE_ACCOUNT)).thenReturn(student.getEmail());
        when(photos.findImageKeysByStudentId(4L)).thenReturn(List.of("a.jpg", "b.jpg"));
        when(links.findOpenForStudent(anyLong(), org.mockito.ArgumentMatchers.any())).thenReturn(List.of());

        service.confirmErasure("t");

        // a rollback takes the list back with the erasure; after the commit GdprFileDeletionJob deletes them
        assertThat(listedForDeletion("quiz-photos")).containsExactly("a.jpg", "b.jpg");
        verify(files, never()).deleteImage(anyString(), anyString());
    }

    @Test
    void thePracticeAnswersKeptForThePlanGoWithTheStudent() throws Exception {
        User student = account(5, Role.STUDENT);
        when(tokens.verify("t", TokenPurpose.ERASE_ACCOUNT)).thenReturn(student.getEmail());
        when(links.findOpenForStudent(anyLong(), org.mockito.ArgumentMatchers.any())).thenReturn(List.of());

        service.confirmErasure("t");

        verify(practiceLog).eraseStudent(5L); // V121: kept a few hours, but an erasure does not wait for the purge
    }

    @Test
    void messagePicturesAreDeletedFromTheMessageFolderAfterTheCommit() throws Exception {
        User student = account(6, Role.STUDENT);
        when(tokens.verify("t", TokenPurpose.ERASE_ACCOUNT)).thenReturn(student.getEmail());
        when(links.findOpenForStudent(anyLong(), org.mockito.ArgumentMatchers.any())).thenReturn(List.of());
        ro.mathlms.messaging.Conversation conversation = new ro.mathlms.messaging.Conversation(
                2L, 6L, 6L, null, null, null, java.time.Instant.now());
        org.springframework.test.util.ReflectionTestUtils.setField(conversation, "id", 40L);
        ro.mathlms.messaging.Message message = new ro.mathlms.messaging.Message(40L, 6L, "uite", java.time.Instant.now());
        message.setImages(new String[] {"poza.jpg"});
        when(conversations.findAllByParticipantOrSubjectStudent(6L)).thenReturn(List.of(conversation));
        when(messages.findAllByConversationIdInOrderByCreatedAtAscIdAsc(List.of(40L))).thenReturn(List.of(message));

        service.confirmErasure("t");

        assertThat(listedForDeletion("uploads/messages")).containsExactly("poza.jpg");
        assertThat(listedForDeletion("quiz-photos")).isEmpty();
        verify(files, never()).deleteImage(anyString(), anyString());
    }
}
