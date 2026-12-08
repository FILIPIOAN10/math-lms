package ro.mathlms.ingest;

import tools.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.web.server.ResponseStatusException;
import ro.mathlms.audit.AuditLog;
import ro.mathlms.content.ChapterRepository;
import ro.mathlms.content.SchoolClassRepository;
import ro.mathlms.quiz.QuestionImageService;
import ro.mathlms.quiz.QuizAdminService;
import ro.mathlms.quiz.QuizItemService;
import ro.mathlms.quiz.QuizItemRepository;
import ro.mathlms.storage.FileService;
import ro.mathlms.user.UserRepository;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** The worker step's failure paths: whatever goes wrong, the teacher gets a reason, never a stuck RUNNING row. */
class AiImportServiceTest {

    private static final Instant NOW = Instant.parse("2026-10-12T10:00:00Z");

    private final AiImportRepository repository = mock(AiImportRepository.class);
    private final FileService fileService = mock(FileService.class);
    private final PageExtractor extractor = mock(PageExtractor.class);
    private final UserRepository users = mock(UserRepository.class);
    private AiImport queued;

    private AiImportService service(String provider, boolean enabled) {
        return new AiImportService(repository, users, mock(SchoolClassRepository.class),
                mock(ChapterRepository.class), mock(QuizAdminService.class), mock(QuizItemService.class), fileService, mock(AuditLog.class),
                List.of(extractor), new AiImportProperties(enabled, provider, 5, 50, "pages", 7, 3), new ObjectMapper(),
                Clock.fixed(NOW, ZoneOffset.UTC), mock(PlatformTransactionManager.class),
                mock(QuizItemRepository.class), mock(QuestionImageService.class), TokenSavingProperties.none());
    }

    @BeforeEach
    void setUp() throws Exception {
        queued = new AiImport(1L, null, null, 1, "[{\"key\":\"p1.jpg\",\"type\":\"image/jpeg\"}]", NOW);
        org.springframework.test.util.ReflectionTestUtils.setField(queued, "id", 7L);
        when(repository.claimNext()).thenReturn(Optional.of(queued));
        when(repository.findById(any())).thenReturn(Optional.of(queued));
        when(fileService.loadImage(anyString(), anyString())).thenReturn(new ByteArrayResource(new byte[]{1, 2, 3}));
        when(extractor.provider()).thenReturn("openai");
    }

    @Test
    void theProvidersOwnMessageReachesTheTeacher() throws Exception {
        when(extractor.extract(any())).thenThrow(new ExtractionException("Poza e prea neclară."));

        assertThat(service("openai", true).processNext()).isTrue();

        assertThat(queued.getStatus()).isEqualTo(AiImportStatus.FAILED);
        assertThat(queued.getError()).isEqualTo("Poza e prea neclară.");
        assertThat(queued.getAttempts()).isEqualTo(1);
    }

    @Test
    void theModelReadsA1800PxCopyOfALargePage() throws Exception {
        java.awt.image.BufferedImage big = new java.awt.image.BufferedImage(3200, 2400,
                java.awt.image.BufferedImage.TYPE_INT_RGB);
        java.io.ByteArrayOutputStream png = new java.io.ByteArrayOutputStream();
        javax.imageio.ImageIO.write(big, "png", png);
        when(fileService.loadImage(anyString(), anyString())).thenReturn(new ByteArrayResource(png.toByteArray()));
        List<Integer> widths = new java.util.ArrayList<>();
        when(extractor.extract(any())).thenAnswer(call -> {
            List<PageExtractor.PageImage> pages = call.getArgument(0);
            for (PageExtractor.PageImage page : pages) {
                widths.add(javax.imageio.ImageIO.read(new java.io.ByteArrayInputStream(page.bytes())).getWidth());
            }
            throw new ExtractionException("stop");
        });

        service("openai", true).processNext();

        assertThat(widths).containsExactly(1800);
    }

    @Test
    void anUnexpectedErrorBecomesAPlainReason() throws Exception {
        when(extractor.extract(any())).thenThrow(new IllegalStateException("HTTP 500 from provider"));

        service("openai", true).processNext();

        assertThat(queued.getError()).isEqualTo(AiImportService.UNREADABLE);
    }

    @Test
    void pagesWithNoQuestionsFailWithAdviceOnTakingThePhoto() throws Exception {
        when(extractor.extract(any())).thenReturn(new PageExtractor.ExtractionResult(List.of(), "m", 10, 1));

        service("openai", true).processNext();

        assertThat(queued.getError()).isEqualTo(AiImportService.NOTHING_FOUND);
    }

    @Test
    void anUnknownProviderFailsTheReadInsteadOfHanging() {
        service("nimeni", true).processNext();

        assertThat(queued.getError()).isEqualTo(AiImportService.NO_PROVIDER);
    }

    @Test
    void whatWasReadIsStoredWithItsCost() throws Exception {
        when(extractor.extract(any())).thenReturn(new PageExtractor.ExtractionResult(List.of(
                new ExtractedItem(1, null, ro.mathlms.quiz.QuizItemType.OPEN, "Rezolvă", List.of(), 10, false, List.of())),
                "gpt-x", 1200, 300));

        service("openai", true).processNext();

        assertThat(queued.getStatus()).isEqualTo(AiImportStatus.DONE);
        assertThat(queued.getProvider()).isEqualTo("openai");
        assertThat(queued.getModel()).isEqualTo("gpt-x");
        assertThat(queued.getInputTokens()).isEqualTo(1200);
        assertThat(queued.getItemsJson()).contains("Rezolvă");
    }

    private void sevenPages() {
        String keys = java.util.stream.IntStream.rangeClosed(1, 7)
                .mapToObj(i -> "{\"key\":\"p" + i + ".jpg\",\"type\":\"image/jpeg\"}")
                .collect(java.util.stream.Collectors.joining(",", "[", "]"));
        queued = new AiImport(1L, null, null, 7, keys, NOW);
        org.springframework.test.util.ReflectionTestUtils.setField(queued, "id", 7L);
        when(repository.claimNext()).thenReturn(Optional.of(queued));
        when(repository.findById(any())).thenReturn(Optional.of(queued));
    }

    private static PageExtractor.ExtractionResult onePerPage(List<PageExtractor.PageImage> pages) {
        List<ExtractedItem> items = new java.util.ArrayList<>();
        for (int page = 1; page <= pages.size(); page++) {
            items.add(new ExtractedItem(page, null, ro.mathlms.quiz.QuizItemType.OPEN, "Exercițiu", List.of(), 5,
                    false, List.of()));
        }
        return new PageExtractor.ExtractionResult(items, "gpt-x", 1000, 100);
    }

    @Test
    void aLongPaperIsReadThreePagesAtATimeAndItsCostAddedUp() throws Exception {
        sevenPages();
        List<Integer> batches = new java.util.ArrayList<>();
        when(extractor.extract(any())).thenAnswer(call -> {
            List<PageExtractor.PageImage> pages = call.getArgument(0);
            batches.add(pages.size());
            return onePerPage(pages);
        });

        service("openai", true).processNext();

        assertThat(batches).containsExactly(3, 3, 1);
        assertThat(queued.getStatus()).isEqualTo(AiImportStatus.DONE);
        assertThat(queued.getPagesRead()).isEqualTo(7);
        assertThat(queued.getInputTokens()).isEqualTo(3000);
        assertThat(queued.getOutputTokens()).isEqualTo(300);
        assertThat(queued.getPartialItemsJson()).isNull();
        for (int page = 1; page <= 7; page++) {
            assertThat(queued.getItemsJson()).contains("\"page\":" + page + ",");
        }
    }

    @Test
    void aFailedBatchKeepsTheOnesBeforeItAndTheRetryReadsOnlyTheRest() throws Exception {
        sevenPages();
        List<Integer> batches = new java.util.ArrayList<>();
        when(extractor.extract(any())).thenAnswer(call -> {
            List<PageExtractor.PageImage> pages = call.getArgument(0);
            batches.add(pages.size());
            if (batches.size() == 2) {
                throw new ExtractionException(PageReading.TOO_SLOW);
            }
            return onePerPage(pages);
        });
        when(users.findByEmail("prof@test.ro")).thenReturn(Optional.of(mock(ro.mathlms.user.User.class)));
        when(repository.findByIdAndTeacherId(any(), any())).thenReturn(Optional.of(queued));
        when(repository.save(any())).thenAnswer(call -> call.getArgument(0));
        AiImportService service = service("openai", true);

        service.processNext();

        assertThat(queued.getStatus()).isEqualTo(AiImportStatus.FAILED);
        assertThat(queued.getPagesRead()).isEqualTo(3);
        assertThat(queued.getError()).startsWith("Am citit paginile 1–3 din 7").endsWith(PageReading.TOO_SLOW);

        service.retry("prof@test.ro", 7L);
        service.processNext();

        assertThat(batches).containsExactly(3, 3, 3, 1); // the first three pages were not sent again
        assertThat(queued.getStatus()).isEqualTo(AiImportStatus.DONE);
        assertThat(queued.getInputTokens()).isEqualTo(3000);
        for (int page = 1; page <= 7; page++) {
            assertThat(queued.getItemsJson()).contains("\"page\":" + page + ",");
        }
    }

    @Test
    void readingAReusedImportAgainCountsAgainstTheDailyLimit() {
        ro.mathlms.user.User prof = mock(ro.mathlms.user.User.class);
        when(prof.getId()).thenReturn(1L);
        when(users.findByEmail("prof@scoala.ro")).thenReturn(Optional.of(prof));
        AiImport source = new AiImport(1L, null, null, 3, "[{\"key\":\"p1.jpg\",\"type\":\"image/jpeg\"}]", NOW);
        org.springframework.test.util.ReflectionTestUtils.setField(source, "id", 8L);
        AiImport reused = new AiImport(1L, null, null, 3, "[{\"key\":\"p1.jpg\",\"type\":\"image/jpeg\"}]", NOW);
        org.springframework.test.util.ReflectionTestUtils.setField(reused, "id", 9L);
        reused.reuse(source, "[]", NOW);
        when(repository.findByIdAndTeacherId(9L, 1L)).thenReturn(Optional.of(reused));
        when(repository.save(any())).thenAnswer(call -> call.getArgument(0));

        when(repository.pagesSince(any(), any())).thenReturn(48L); // 48 + 3 > 50
        assertThatThrownBy(() -> service("openai", true).retry("prof@scoala.ro", 9L))
                .isInstanceOf(AiImportConflictException.class).hasMessageContaining("limita de azi");
        assertThat(reused.getStatus()).isEqualTo(AiImportStatus.DONE);

        when(repository.pagesSince(any(), any())).thenReturn(47L); // 47 + 3 = 50: still allowed
        service("openai", true).retry("prof@scoala.ro", 9L);
        assertThat(reused.getStatus()).isEqualTo(AiImportStatus.QUEUED);
    }

    @Test
    void anEmptyQueueDoesNothing() {
        when(repository.claimNext()).thenReturn(Optional.empty());

        assertThat(service("openai", true).processNext()).isFalse();
    }

    @Test
    void switchedOffTheFeatureIsNotThere() {
        AiImportService off = service("openai", false);

        assertThat(off.settings("prof@scoala.ro").enabled()).isFalse();
        assertThatThrownBy(() -> off.list("prof@scoala.ro")).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> off.get("prof@scoala.ro", 1L)).isInstanceOf(ResponseStatusException.class);
    }
}
