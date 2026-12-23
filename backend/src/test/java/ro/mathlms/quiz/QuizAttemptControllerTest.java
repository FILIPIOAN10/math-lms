package ro.mathlms.quiz;

import org.junit.jupiter.api.Test;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.web.multipart.MultipartFile;
import ro.mathlms.quiz.StudentQuizDtos.AttemptResultDto;
import ro.mathlms.quiz.StudentQuizDtos.AnswerFeedbackDto;
import ro.mathlms.quiz.StudentQuizDtos.HintDto;
import ro.mathlms.quiz.StudentQuizDtos.AttemptResultViewDto;
import ro.mathlms.quiz.StudentQuizDtos.MyAttemptDto;
import ro.mathlms.quiz.StudentQuizDtos.QuizPreviewDto;
import ro.mathlms.quiz.StudentQuizDtos.StartedAttemptDto;

import java.util.Optional;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class QuizAttemptControllerTest {

    private final QuizAttemptService service = mock(QuizAttemptService.class);
    private final QuizAttemptController controller = new QuizAttemptController(service,
            new ro.mathlms.idempotency.IdempotencyService(org.mockito.Mockito.mock(ro.mathlms.idempotency.IdempotencyKeyRepository.class),
                    java.time.Clock.systemUTC()));
    private final Authentication auth =
            new UsernamePasswordAuthenticationToken("elev@scoala.ro", null);

    @Test
    void listMapsPublishedToSummaries() {
        Quiz published = new Quiz("Simulare EN", "d");
        published.publish();
        when(service.listOffered("elev@scoala.ro")).thenReturn(List.of(
                StudentQuizDtos.OfferedQuizDto.of(published, new AttemptAllowance(2, 1, null), 0)));

        List<StudentQuizDtos.OfferedQuizDto> result = controller.list(auth);

        assertThat(result).singleElement().satisfies(dto -> {
            assertThat(dto.title()).isEqualTo("Simulare EN");
            assertThat(dto.status()).isEqualTo(QuizStatus.PUBLISHED);
            assertThat(dto.attemptsUsed()).isEqualTo(1);
        });
    }

    @Test
    void progressDelegatesWithPrincipalEmail() {
        when(service.getProgress("elev@scoala.ro")).thenReturn(List.of());

        assertThat(controller.progress(auth)).isEmpty();
        verify(service).getProgress("elev@scoala.ro");
    }

    @Test
    void startDelegatesWithPrincipalEmail() {
        StartedAttemptDto dto = new StartedAttemptDto(50L, QuizAttemptStatus.IN_PROGRESS, null, List.of(), null, null, AttemptMode.TEST, List.of());
        when(service.startAttempt(10L, "elev@scoala.ro", AttemptMode.TEST)).thenReturn(dto);

        assertThat(controller.start(10L, AttemptMode.TEST, auth)).isEqualTo(dto);
    }

    @Test
    void startPassesThePracticeModeThrough() {
        StartedAttemptDto dto = new StartedAttemptDto(51L, QuizAttemptStatus.IN_PROGRESS, null, List.of(), null, null, AttemptMode.PRACTICE, List.of());
        when(service.startAttempt(10L, "elev@scoala.ro", AttemptMode.PRACTICE)).thenReturn(dto);

        assertThat(controller.start(10L, AttemptMode.PRACTICE, auth)).isEqualTo(dto);
    }

    @Test
    void myAttemptsDelegatesWithPrincipalEmail() {
        List<MyAttemptDto> mine = List.of(new MyAttemptDto(
                50L, 10L, "Simulare EN", QuizAttemptStatus.GRADED, null, null, 7, AttemptMode.TEST, 35, true));
        when(service.listMyAttempts("elev@scoala.ro")).thenReturn(mine);

        assertThat(controller.myAttempts(auth)).isEqualTo(mine);
    }

    @Test
    void answerReturns204AndDelegatesOptionWithTheBrowsersCounter() {
        java.util.UUID browser = java.util.UUID.randomUUID();
        when(service.saveResponse(50L, 100L, 1000L, browser, 7L, null, "elev@scoala.ro")).thenReturn(Optional.empty());

        ResponseEntity<AnswerFeedbackDto> response =
                controller.answer(50L, 100L, new AnswerRequest(1000L, browser, 7L), auth);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT); // a graded test reveals nothing
        assertThat(response.getBody()).isNull();
        verify(service).saveResponse(50L, 100L, 1000L, browser, 7L, null, "elev@scoala.ro");
    }

    @Test
    void answerPassesHowSureTheStudentWasThrough() {
        java.util.UUID browser = java.util.UUID.randomUUID();
        when(service.saveResponse(50L, 100L, 1000L, browser, 8L, Confidence.GUESS, "elev@scoala.ro"))
                .thenReturn(Optional.empty());

        controller.answer(50L, 100L, new AnswerRequest(1000L, browser, 8L, null, null, Confidence.GUESS), auth);

        verify(service).saveResponse(50L, 100L, 1000L, browser, 8L, Confidence.GUESS, "elev@scoala.ro");
    }

    @Test
    void aPracticeAnswerReturns200WithTheFeedback() {
        AnswerFeedbackDto feedback = new AnswerFeedbackDto(true, 1000L, "barem");
        when(service.saveResponse(50L, 100L, 1000L, null, null, null, "elev@scoala.ro")).thenReturn(Optional.of(feedback));

        ResponseEntity<AnswerFeedbackDto> response =
                controller.answer(50L, 100L, new AnswerRequest(1000L), auth);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody()).isEqualTo(feedback);
    }

    @Test
    void uploadPhotoReturnsTheAnswersPhotoIds() {
        MultipartFile file = new MockMultipartFile("file", "r.jpg", "image/jpeg", "bytes".getBytes());
        StudentQuizDtos.PhotosDto photos = new StudentQuizDtos.PhotosDto(List.of(7L, 8L), null);
        when(service.uploadOpenPhoto(50L, 101L, file, 6L, "elev@scoala.ro")).thenReturn(photos);

        assertThat(controller.uploadPhoto(50L, 101L, file, 6L, auth)).isEqualTo(photos);
    }

    @Test
    void deletePhotoReturnsThePhotosLeft() {
        StudentQuizDtos.PhotosDto left = new StudentQuizDtos.PhotosDto(List.of(8L), null);
        when(service.deleteOpenPhoto(50L, 101L, 7L, "elev@scoala.ro")).thenReturn(left);

        assertThat(controller.deletePhoto(50L, 101L, 7L, auth)).isEqualTo(left);
    }

    @Test
    void previewDelegatesWithPrincipalEmail() {
        QuizPreviewDto preview = new QuizPreviewDto(10L, "Simulare EN", null, 30, false, 3, 11, 1, 0, null, null, null, 0, 0);
        when(service.getPreview(10L, "elev@scoala.ro")).thenReturn(preview);

        assertThat(controller.preview(10L, auth)).isEqualTo(preview);
    }

    @Test
    void ownPhotoIsServedInlineWithItsImageType() {
        Resource image = new ByteArrayResource("img".getBytes()) {
            @Override
            public String getFilename() {
                return "stored.jpg";
            }
        };
        when(service.getOwnPhoto(50L, 101L, 7L, "elev@scoala.ro")).thenReturn(image);

        ResponseEntity<Resource> response = controller.ownPhoto(50L, 101L, 7L, auth);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getHeaders().getContentType()).isEqualTo(MediaType.IMAGE_JPEG);
        assertThat(response.getHeaders().getFirst(HttpHeaders.CONTENT_DISPOSITION)).isEqualTo("inline; filename=\"stored.jpg\"");
        // a minor's photographed work: never kept in a shared or browser cache
        assertThat(response.getHeaders().getCacheControl()).contains("no-store");
        assertThat(response.getBody()).isSameAs(image);
    }

    @Test
    void resultDelegatesToService() {
        AttemptResultViewDto view = new AttemptResultViewDto(
                50L, "Simulare EN", QuizAttemptStatus.GRADED, 5, 35, List.of(), AttemptMode.TEST, null, 10L, false, false);
        when(service.getResult(50L, "elev@scoala.ro")).thenReturn(view);

        assertThat(controller.result(50L, auth)).isEqualTo(view);
    }

    @Test
    void submitDelegatesAndReturnsResult() {
        AttemptResultDto dto =
                new AttemptResultDto(50L, QuizAttemptStatus.GRADED, 5, 5, 5);
        when(service.submit(50L, "elev@scoala.ro")).thenReturn(dto);

        assertThat(controller.submit(50L, null, auth)).isEqualTo(dto);
    }

    @Test
    void hintDelegatesWithPrincipalEmail() {
        HintDto hint = new HintDto(1, "indiciul 1", 3);
        when(service.revealHint(50L, 100L, 1, "elev@scoala.ro")).thenReturn(hint);

        assertThat(controller.hint(50L, 100L, 1, auth)).isEqualTo(hint);
    }
}
