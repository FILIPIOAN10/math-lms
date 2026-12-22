package ro.mathlms.ingest;

import ro.mathlms.common.AiQueue;
import ro.mathlms.common.AfterTransaction;
import tools.jackson.core.JacksonException;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;
import ro.mathlms.audit.AuditAction;
import ro.mathlms.audit.AuditEvent;
import ro.mathlms.audit.AuditLog;
import ro.mathlms.content.ChapterRepository;
import ro.mathlms.content.RoCount;
import ro.mathlms.content.SchoolClassRepository;
import ro.mathlms.ingest.AiImportDtos.AiImportDto;
import ro.mathlms.ingest.AiImportDtos.AiImportSettingsDto;
import ro.mathlms.ingest.AiImportDtos.CreateQuizFromImportRequest;
import ro.mathlms.ingest.AiImportDtos.FigureCrop;
import ro.mathlms.ingest.PageExtractor.ExtractionResult;
import ro.mathlms.ingest.PageExtractor.PageImage;
import ro.mathlms.quiz.InvalidQuizException;
import ro.mathlms.quiz.QuestionImageService;
import ro.mathlms.quiz.ItemRequest;
import ro.mathlms.quiz.Quiz;
import ro.mathlms.quiz.QuizAdminService;
import ro.mathlms.quiz.QuizSettings;
import ro.mathlms.quiz.QuizItemService;
import ro.mathlms.quiz.QuizItem;
import ro.mathlms.quiz.QuizItemRepository;
import ro.mathlms.quiz.QuizNotFoundException;
import ro.mathlms.storage.FileService;
import ro.mathlms.storage.ImageUploadSanitizer;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.Set;

/**
 * Faza 3: a quiz from photographed textbook pages. The teacher uploads 1-5 pages (stored, QUEUED); the worker reads
 * them with the configured {@link PageExtractor} (DONE with questions, or FAILED with a reason); the teacher reviews
 * the questions, marks the right options and makes a DRAFT quiz, after which the page files are deleted.
 *
 * <p>Reading takes tens of seconds and calls an outside service, so it never runs inside a transaction (the lesson of
 * the e-commerce Stripe audit): a short transaction claims the row, the call runs with none open, a new one saves the
 * result. Only textbook pages are sent (decision 2026-10-12) - never student work or personal data.
 */
@Service
public class AiImportService implements AiQueue {

    private static final Logger log = LoggerFactory.getLogger(AiImportService.class);

    static final ZoneId ZONE = ZoneId.of("Europe/Bucharest");
    /** The browser shrinks pages before upload (a readable page is well under 1 MB); this bounds a direct call. */
    static final long MAX_PAGE_BYTES = 4L * 1024 * 1024;
    /** The longer side of the copy of a page the model reads; the stored page may be larger (up to 3200 px). */
    static final int AI_PAGE_SIDE = 1800;
    /** Direct PDF uploads are capped before PDFBox reads or renders them. */
    static final long MAX_PDF_BYTES = 30L * 1024 * 1024;
    static final int MAX_ATTEMPTS = 3;
    /** A read that has run this long is not running any more (the app restarted mid-read). */
    static final Duration STUCK_AFTER = Duration.ofMinutes(10);
    private static final Set<String> TYPES = Set.of("image/png", "image/jpeg");
    private static final TypeReference<List<StoredPage>> PAGES = new TypeReference<>() { };
    private static final TypeReference<List<ExtractedItem>> ITEMS = new TypeReference<>() { };

    static final String INTERRUPTED = "Citirea a fost întreruptă (serverul a repornit). Încearcă din nou.";
    static final String UNREADABLE = "Nu am putut citi paginile. Încearcă din nou peste câteva minute.";
    static final String NO_PROVIDER = "Citirea din poze nu e configurată pe server.";
    static final String NOTHING_FOUND = "Nu am găsit niciun exercițiu în poze. Fotografiază pagina mai de aproape, drept și cu lumină bună.";

    /** A stored page file and the type it was uploaded as (sent to the provider as is). */
    record StoredPage(String key, String type) {
    }

    private final AiImportRepository repository;
    private final UserRepository userRepository;
    private final SchoolClassRepository schoolClassRepository;
    private final ChapterRepository chapterRepository;
    private final QuizAdminService quizAdminService;
    private final QuizItemService itemService;
    private final FileService fileService;
    private final AuditLog auditLog;
    private final List<PageExtractor> extractors;
    private final AiImportProperties properties;
    private final ObjectMapper objectMapper;
    private final Clock clock;
    private final TransactionTemplate tx;
    /** {@link #create}'s writes; the PDF work stays outside them (audit L2). */
    private final TransactionTemplate uploadTx;
    private final QuizItemRepository itemRepository;
    private final QuestionImageService questionImages;
    private final TokenSavingProperties savings;
    private final TextLayerShadow shadow;

    public AiImportService(AiImportRepository repository, UserRepository userRepository,
                           SchoolClassRepository schoolClassRepository, ChapterRepository chapterRepository,
                           QuizAdminService quizAdminService, QuizItemService itemService, FileService fileService, AuditLog auditLog,
                           List<PageExtractor> extractors, AiImportProperties properties, ObjectMapper objectMapper,
                           Clock clock, PlatformTransactionManager transactionManager,
                           QuizItemRepository itemRepository,
                           QuestionImageService questionImages, TokenSavingProperties savings,
                           TextLayerShadow shadow) {
        this.savings = savings;
        this.shadow = shadow;
        this.itemRepository = itemRepository;
        this.questionImages = questionImages;
        this.repository = repository;
        this.userRepository = userRepository;
        this.schoolClassRepository = schoolClassRepository;
        this.chapterRepository = chapterRepository;
        this.quizAdminService = quizAdminService;
        this.itemService = itemService;
        this.fileService = fileService;
        this.auditLog = auditLog;
        this.extractors = extractors;
        this.properties = properties;
        this.objectMapper = objectMapper;
        this.clock = clock;
        this.tx = new TransactionTemplate(transactionManager);
        this.tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        this.uploadTx = new TransactionTemplate(transactionManager);
    }

    // --- teacher ---

    @Transactional(readOnly = true)
    public AiImportSettingsDto settings(String email) {
        if (!properties.enabled()) {
            return new AiImportSettingsDto(false, 0, 0, 0);
        }
        return new AiImportSettingsDto(true, properties.maxPages(), properties.dailyPageLimit(),
                repository.pagesSince(teacher(email).getId(), startOfToday()));
    }

    /** Stores the pages and queues them for reading; the worker picks them up within seconds. */
    public AiImportDto create(String email, List<MultipartFile> files, Long schoolClassId, Long chapterId) {
        return create(email, files, null, schoolClassId, chapterId);
    }

    /**
     * As above; {@code sourcePdf} is the PDF the browser drew {@code files} from, sent alongside only so its text layer
     * can be read (app.ai.savings.text-layer). It is never stored and never shown.
     * <p>
     * Audit L2: the pages are checked, and a PDF rendered or read, before the transaction opens, so no database
     * connection waits on PDFBox (up to 30 s, and it cannot be interrupted). SHADOW, which only logs what the text layer
     * would have spared, reads it once the upload is stored, on a thread of its own ({@link TextLayerShadow}).
     */
    public AiImportDto create(String email, List<MultipartFile> files, MultipartFile sourcePdf, Long schoolClassId,
                              Long chapterId) {
        requireEnabled();
        List<MultipartFile> uploads = files == null ? List.of() : files.stream().filter(f -> f != null && !f.isEmpty()).toList();
        if (uploads.isEmpty()) {
            throw new InvalidQuizException("Alege cel puțin o poză cu o pagină din manual.");
        }
        TokenSavingProperties.TextLayerMode mode = savings.textLayer();
        // ON reads the text layer now, since it decides whether the AI reads the pages at all: a PDF sent whole gives it
        // from the same parse that renders it, else the PDF the browser drew the pages from is read for it.
        List<Optional<PdfTextLayer.Layer>> found = new ArrayList<>();
        boolean whole = uploads.size() == 1;
        List<MultipartFile> pages = pagesOf(uploads, whole && mode == TokenSavingProperties.TextLayerMode.ON ? found::add : null);
        if (pages.size() > properties.maxPages()) {
            throw new InvalidQuizException("Poți trimite cel mult " + properties.maxPages() + " pagini odată.");
        }
        for (MultipartFile page : pages) {
            if (page.getContentType() == null || !TYPES.contains(page.getContentType())) {
                throw new InvalidQuizException("Pozele trebuie să fie JPG sau PNG.");
            }
            if (page.getSize() > MAX_PAGE_BYTES) {
                throw new InvalidQuizException("O poză e prea mare (maxim 4 MB).");
            }
        }
        byte[] source = mode == TokenSavingProperties.TextLayerMode.OFF ? null : pdfBytes(sourcePdf);
        Optional<PdfTextLayer.Layer> textLayer = found.isEmpty() ? Optional.empty() : found.getFirst();
        if (textLayer.isEmpty() && source != null && mode == TokenSavingProperties.TextLayerMode.ON) {
            textLayer = PdfPages.textLayer(source, pages.size());
        }
        String pagesHash = fingerprint(pages);
        Optional<PdfTextLayer.Layer> layer = textLayer;
        AiImportDto created = uploadTx.execute(status -> store(email, pages, pagesHash, layer, schoolClassId, chapterId));
        // SHADOW: now that the upload is stored, on a thread of its own; pages already read before are not measured again.
        if (mode == TokenSavingProperties.TextLayerMode.SHADOW && created.reusedFrom() == null) {
            byte[] pdf = source != null ? source : whole ? pdfBytes(uploads.getFirst()) : null;
            if (pdf != null) {
                int pageCount = pages.size();
                shadow.read(pdf, pageCount, later -> readTextLayer(later, pageCount));
            }
        }
        return created;
    }

    /** The bytes of {@code file} when it is a PDF whose text layer may be read; null otherwise. */
    private static byte[] pdfBytes(MultipartFile file) {
        if (file == null || file.isEmpty() || file.getSize() > MAX_PDF_BYTES) {
            return null;
        }
        try {
            byte[] bytes = file.getBytes();
            return ImageUploadSanitizer.hasPdfSignature(bytes) ? bytes : null;
        } catch (IOException e) {
            return null;
        }
    }

    /**
     * The upload's writes, in one transaction: the teacher's lock and daily count, the pages stored (deleted again if it
     * rolls back) and the row the worker picks up.
     */
    private AiImportDto store(String email, List<MultipartFile> pages, String pagesHash,
                              Optional<PdfTextLayer.Layer> textLayer, Long schoolClassId, Long chapterId) {
        User teacher = teacher(email);
        // The same pages read before (re-importing a test, the same PDF again): reuse that reading, no AI call. With
        // share-readings on, a reading made for another teacher counts too (the same official paper, byte for byte).
        Optional<AiImport> earlier = repository.findFirstByTeacherIdAndPagesHashAndStatusOrderByIdDesc(
                teacher.getId(), pagesHash, AiImportStatus.DONE);
        if (earlier.isEmpty() && savings.shareReadings()) {
            earlier = repository.findSharedReading(pagesHash);
            earlier.ifPresent(source -> log.info("AI import: pages already read in import {}, reused for teacher {}",
                    source.getId(), teacher.getId()));
        }
        // A born-digital PDF whose every question passes EnPaperParser's checks needs no AI at all.
        List<ExtractedItem> direct = earlier.isEmpty() ? readTextLayer(textLayer, pages.size()) : null;
        // One upload at a time per teacher: the count below then sees the pages of the one before (same transaction
        // as the row that counts them).
        userRepository.lockById(teacher.getId());
        long used = repository.pagesSince(teacher.getId(), startOfToday());
        if (earlier.isEmpty() && direct == null && used + pages.size() > properties.dailyPageLimit()) {
            long left = Math.max(0, properties.dailyPageLimit() - used);
            String limit = RoCount.of(properties.dailyPageLimit(), "pagină", "pagini");
            throw new InvalidQuizException(left == 0
                    ? "Ai atins limita de azi (" + limit + "). Mâine poți trimite din nou."
                    : "Azi mai poți trimite doar " + RoCount.of(left, "pagină", "pagini") + " (limita e " + limit + " pe zi).");
        }
        if (schoolClassId != null && !schoolClassRepository.existsById(schoolClassId)) {
            throw new InvalidQuizException("Clasa aleasă nu mai există.");
        }
        if (chapterId != null && !chapterRepository.existsById(chapterId)) {
            throw new InvalidQuizException("Capitolul ales nu mai există.");
        }
        List<StoredPage> stored = new ArrayList<>();
        for (MultipartFile page : pages) {
            try {
                String key = fileService.uploadImage(properties.pagesDir(), page);
                stored.add(new StoredPage(key, page.getContentType()));
                whenRolledBack(key);
            } catch (IOException e) {
                throw new UncheckedIOException("Nu am putut salva poza", e);
            }
        }
        AiImport fresh = new AiImport(teacher.getId(), schoolClassId, chapterId, stored.size(), write(stored), clock.instant());
        fresh.fingerprint(pagesHash);
        earlier.ifPresent(source -> fresh.reuse(source,
                write(ExtractedItems.inExamOrder(parse(source.getItemsJson(), ITEMS))), clock.instant()));
        if (direct != null) {
            fresh.readFromTextLayer(write(direct), clock.instant());
        }
        return dto(repository.save(fresh), false);
    }

    /**
     * The questions read from the PDF's own text, or null when the AI should read it: no usable text layer, a
     * question that fails the checks, or SHADOW mode (which only logs what would have happened, to measure first).
     */
    private List<ExtractedItem> readTextLayer(Optional<PdfTextLayer.Layer> layer, int pageCount) {
        if (layer.isEmpty()) {
            return null;
        }
        EnPaperParser.Parsed parsed;
        try {
            parsed = EnPaperParser.parse(layer.get());
        } catch (RuntimeException e) {
            log.warn("PDF text layer: parser failed, the AI reads it", e);
            return null;
        }
        List<ExtractedItem> items = ExtractedItems.normalize(parsed.items(), pageCount);
        boolean usable = parsed.allSafe() && !items.isEmpty();
        log.info("PDF text layer ({}): {} -> {}", savings.textLayer(), parsed.summary(),
                usable ? "readable without AI" : "needs the AI");
        return usable && savings.textLayer() == TokenSavingProperties.TextLayerMode.ON ? items : null;
    }

    /** SHA-256 of the pages' bytes, in order: the same photos (or the same PDF, rendered alike) give the same hash. */
    private static String fingerprint(List<MultipartFile> pages) {
        try {
            java.security.MessageDigest digest = java.security.MessageDigest.getInstance("SHA-256");
            for (MultipartFile page : pages) {
                byte[] bytes = page.getBytes();
                digest.update(java.nio.ByteBuffer.allocate(Integer.BYTES).putInt(bytes.length).array()); // page boundaries count
                digest.update(bytes);
            }
            return java.util.HexFormat.of().formatHex(digest.digest());
        } catch (IOException e) {
            throw new UncheckedIOException("Nu am putut citi pozele", e);
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    /**
     * Images are signature-checked, orientation-corrected and re-encoded so EXIF is removed. A scanned PDF becomes
     * pages rendered to clean JPEGs; its signature, size, page count and processing time are bounded server-side.
     */
    private List<MultipartFile> pagesOf(List<MultipartFile> uploads,
                                        java.util.function.Consumer<Optional<PdfTextLayer.Layer>> textLayer) {
        boolean withText = textLayer != null;
        List<MultipartFile> pages = new ArrayList<>();
        for (MultipartFile upload : uploads) {
            if (pages.size() >= properties.maxPages()) {
                throw new InvalidQuizException("Poți trimite cel mult " + properties.maxPages() + " pagini odată.");
            }
            byte[] bytes;
            if (upload.getSize() > MAX_PDF_BYTES) {
                throw new InvalidQuizException("Un fișier poate avea cel mult 30 MB.");
            }
            try {
                bytes = upload.getBytes();
            } catch (IOException e) {
                throw new UncheckedIOException("Nu am putut citi PDF-ul", e);
            }
            if (ImageUploadSanitizer.hasPdfSignature(bytes)) {
                PdfPages.Read read = PdfPages.read(bytes, properties.maxPages() - pages.size(), withText);
                if (withText) {
                    textLayer.accept(read.textLayer());
                }
                List<byte[]> rendered = read.pages();
                for (int i = 0; i < rendered.size(); i++) {
                    pages.add(new JpegUpload(rendered.get(i), "pagina-" + (i + 1) + ".jpg"));
                }
            } else {
                pages.add(ImageUploadSanitizer.sanitize(upload, MAX_PAGE_BYTES));
            }
        }
        return pages;
    }

    @Transactional(readOnly = true)
    public List<AiImportDto> list(String email) {
        requireEnabled();
        return repository.findTop20ByTeacherIdOrderByIdDesc(teacher(email).getId()).stream()
                .map(i -> dto(i, false)).toList();
    }

    @Transactional(readOnly = true)
    public AiImportDto get(String email, Long id) {
        requireEnabled();
        return dto(own(email, id), true);
    }

    /** Page {@code number} (1-based), for the review screen. Only the teacher who uploaded it. */
    @Transactional(readOnly = true)
    public Resource page(String email, Long id, int number) {
        requireEnabled();
        List<StoredPage> pages = pages(own(email, id));
        if (number < 1 || number > pages.size()) {
            throw new QuizNotFoundException("AiImport page", (long) number);
        }
        try {
            return fileService.loadImage(properties.pagesDir(), pages.get(number - 1).key());
        } catch (IOException e) {
            throw new QuizNotFoundException("AiImport page", (long) number);
        }
    }

    /** "Încearcă din nou" on a failed import whose pages are still kept. */
    @Transactional
    public AiImportDto retry(String email, Long id) {
        requireEnabled();
        AiImport ai = own(email, id);
        boolean reused = ai.getStatus() == AiImportStatus.DONE && (ai.getReusedFrom() != null || ai.readFromTextLayer());
        if (ai.getStatus() != AiImportStatus.FAILED && !reused) {
            throw new AiImportConflictException("Doar o citire eșuată, refolosită sau făcută fără AI poate fi reluată.");
        }
        if (!ai.hasPages()) {
            throw new AiImportConflictException("Pozele nu mai sunt păstrate. Încarcă paginile din nou.");
        }
        if (ai.getAttempts() >= MAX_ATTEMPTS) {
            throw new AiImportConflictException("Am încercat deja de " + MAX_ATTEMPTS
                    + " ori. Fă poze mai clare și încarcă-le din nou.");
        }
        // A failed read was paid for when it was sent; reading a reused one again is a new read of its pages.
        if (reused) {
            userRepository.lockById(ai.getTeacherId()); // as in create(): one counted read at a time
            long used = repository.pagesSince(ai.getTeacherId(), startOfToday());
            if (used + ai.getPageCount() > properties.dailyPageLimit()) {
                throw new AiImportConflictException("Ai atins limita de azi ("
                        + RoCount.of(properties.dailyPageLimit(), "pagină", "pagini") + "). Mâine poți citi din nou.");
            }
        }
        ai.requeue();
        return dto(repository.save(ai), false);
    }

    /** Throws the import away, page files included. A read already under way finishes into nothing. */
    @Transactional
    public void discard(String email, Long id) {
        requireEnabled();
        AiImport ai = own(email, id);
        List<StoredPage> pages = pages(ai);
        repository.delete(ai);
        deleteAfterCommit(pages);
    }

    /**
     * The reviewed questions become a DRAFT quiz, all or nothing (the quiz builder's own rules apply: a grilă needs
     * exactly one correct option). Each requested figure is cut out of its page photo and becomes its question's
     * picture. The page files are then deleted - the quiz (with the cut figures) is what is kept.
     */
    @Transactional
    public Long createQuiz(String email, Long id, CreateQuizFromImportRequest request) {
        requireEnabled();
        AiImport ai = own(email, id);
        if (ai.getQuizId() != null) {
            throw new AiImportConflictException("Testul din aceste poze a fost deja creat.");
        }
        if (ai.getStatus() != AiImportStatus.DONE) {
            throw new AiImportConflictException("Pozele nu au fost citite încă.");
        }
        List<StoredPage> pages = pages(ai);
        List<FigureCrop> figures = request.figures() == null ? List.of() : request.figures();
        checkFigures(figures, request.items().size(), pages.size());
        Quiz quiz = quizAdminService.createQuiz(new QuizSettings(request.title(), null, request.schoolClassId(), null,
                false, request.chapterId(), Quiz.DEFAULT_ATTEMPTS));
        List<ItemRequest> items = new ArrayList<>();
        int position = 0;
        for (ItemRequest item : request.items()) {
            items.add(new ItemRequest(item.type(), position++, item.statement(),
                    item.points(), item.solution(), ExtractedItems.withMathOptions(item.options()), item.hints(),
                    item.chapterId(), item.section(),
                    item.imageRequired(), item.parts(), item.enChapterId()));
        }
        itemService.addItems(quiz.getId(), items);
        attachFigures(quiz.getId(), figures, pages);
        ai.linkQuiz(quiz.getId());
        ai.forgetPages();
        repository.save(ai);
        deleteAfterCommit(pages);
        auditLog.record(AuditEvent.of(AuditAction.QUIZ_FROM_PHOTOS, quiz.getId(), quiz.getTitle())
                .details(RoCount.of(request.items().size(), "întrebare", "întrebări") + " din "
                        + RoCount.of(ai.getPageCount(), "pagină", "pagini")));
        return quiz.getId();
    }

    /** Every figure points at a kept question and a sent page, with a box that is a rectangle - or nothing is made. */
    private static void checkFigures(List<FigureCrop> figures, int itemCount, int pageCount) {
        for (FigureCrop figure : figures) {
            List<Integer> box = figure.box();
            boolean rectangle = box.get(0) < box.get(2) && box.get(1) < box.get(3);
            if (figure.index() >= itemCount || figure.page() > pageCount || !rectangle) {
                throw new InvalidQuizException("Decupajul desenului de la întrebarea " + (figure.index() + 1)
                        + " nu mai corespunde pozelor. Ajustează-l sau scoate-l.");
            }
        }
    }

    /**
     * Cuts each figure out of its page and puts it under its question, as if the teacher had uploaded it. A page that
     * cannot be read leaves that question as before - flagged "has a drawing", for the teacher to add by hand - rather
     * than failing the whole quiz over one picture.
     */
    private void attachFigures(Long quizId, List<FigureCrop> figures, List<StoredPage> pages) {
        if (figures.isEmpty()) {
            return;
        }
        List<QuizItem> created = itemRepository.findByQuizIdOrderByPosition(quizId);
        for (FigureCrop figure : figures) {
            QuizItem item = created.get(figure.index());
            try {
                byte[] page = fileService.loadImage(properties.pagesDir(), pages.get(figure.page() - 1).key())
                        .getContentAsByteArray();
                // the part of the page around it is kept too, so the cut can be adjusted in the test editor later
                FigureCropper.Region region = FigureCropper.region(page, figure.box());
                questionImages.attachFigure(item.getId(), figureUpload(FigureCropper.crop(page, figure.box())),
                        new JpegUpload(region.bytes(), "pagina-desenului.jpg"), region.box());
            } catch (IOException e) {
                log.warn("Quiz {}: the figure of question {} could not be cut from page {} - left for the teacher",
                        quizId, figure.index() + 1, figure.page(), e);
            }
        }
    }

    /** A cut figure is a PNG, or a JPEG when it was too big for one. */
    static JpegUpload figureUpload(byte[] bytes) {
        boolean png = bytes.length > 3 && (bytes[0] & 0xFF) == 0x89 && bytes[1] == 'P' && bytes[2] == 'N' && bytes[3] == 'G';
        return png ? new JpegUpload(bytes, "figura.png", "image/png") : new JpegUpload(bytes, "figura.jpg", "image/jpeg");
    }

    /** An image made here (a cut figure, a rendered PDF page), handed on as an upload of its own. */
    record JpegUpload(byte[] bytes, String filename, String contentType) implements MultipartFile {

        JpegUpload(byte[] bytes, String filename) {
            this(bytes, filename, "image/jpeg");
        }

        @Override
        public String getName() {
            return "file";
        }

        @Override
        public String getOriginalFilename() {
            return filename;
        }

        @Override
        public String getContentType() {
            return contentType;
        }

        @Override
        public boolean isEmpty() {
            return bytes.length == 0;
        }

        @Override
        public long getSize() {
            return bytes.length;
        }

        @Override
        public byte[] getBytes() {
            return bytes.clone();
        }

        @Override
        public java.io.InputStream getInputStream() {
            return new java.io.ByteArrayInputStream(bytes);
        }

        @Override
        public void transferTo(java.io.File dest) throws IOException {
            java.nio.file.Files.write(dest.toPath(), bytes);
        }
    }

    // --- worker ---

    /**
     * Reads the oldest waiting import, if any; {@code false} when the queue is empty. Three steps, no transaction
     * around the provider call: claim (QUEUED -> RUNNING), read, save (DONE | FAILED).
     */
    public boolean processNext() {
        Optional<Claimed> claimed = tx.execute(status -> repository.claimNext().map(ai -> {
            ai.start(clock.instant());
            repository.save(ai);
            List<ExtractedItem> soFar = ai.getPartialItemsJson() == null
                    ? List.of() : parse(ai.getPartialItemsJson(), ITEMS);
            return new Claimed(ai.getId(), pages(ai), ai.getPagesRead(), soFar);
        }));
        if (claimed == null || claimed.isEmpty()) {
            return false;
        }
        long id = claimed.get().id();
        Outcome outcome = read(claimed.get());
        tx.executeWithoutResult(status -> repository.findById(id).ifPresent(ai -> {
            if (ai.getStatus() != AiImportStatus.RUNNING) {
                return; // discarded and re-made meanwhile, or recovered as stuck: not ours to finish
            }
            if (outcome.error() != null) {
                if (NOTHING_FOUND.equals(outcome.error())) {
                    ai.forgetProgress(); // every page was read and gave nothing: "try again" reads them all again
                }
                ai.fail(outcome.error(), clock.instant());
            } else {
                ai.succeed(write(outcome.items()), provider().map(PageExtractor::provider).orElse(null), clock.instant());
            }
            repository.save(ai);
        }));
        return true;
    }

    /** A claimed import: its pages, how many of them an earlier run already read, and what those gave. */
    private record Claimed(long id, List<StoredPage> pages, int pagesRead, List<ExtractedItem> soFar) {
    }

    private record Outcome(List<ExtractedItem> items, String error) {
        static Outcome failed(String error) {
            return new Outcome(null, error);
        }
    }

    /**
     * Runs with no transaction open; every failure becomes a reason the teacher can read. The pages go to the provider
     * a few at a time ({@code batchPages}): each batch that comes back is saved at once, so a timeout on pages 7-9
     * keeps pages 1-6 and "Încearcă din nou" reads only the rest.
     */
    private Outcome read(Claimed claimed) {
        long id = claimed.id();
        Optional<PageExtractor> extractor = provider();
        if (extractor.isEmpty()) {
            log.error("AI import {}: no PageExtractor named '{}'", id, properties.provider());
            return Outcome.failed(NO_PROVIDER);
        }
        try {
            List<PageImage> pages = new ArrayList<>();
            List<PageImage> forTheAi = new ArrayList<>();
            for (StoredPage page : claimed.pages()) {
                PageImage stored = new PageImage(fileService.loadImage(properties.pagesDir(), page.key()).getContentAsByteArray(),
                        page.type());
                pages.add(stored);
                // Pages are kept large for the figures cut out of them; the model reads a smaller copy (fewer tokens).
                forTheAi.add(PageImageShrinker.shrink(stored, AI_PAGE_SIDE));
            }
            List<ExtractedItem> raw = new ArrayList<>(claimed.soFar());
            int batch = Math.max(1, properties.batchPages());
            for (int from = Math.min(claimed.pagesRead(), pages.size()); from < pages.size(); from += batch) {
                int to = Math.min(pages.size(), from + batch);
                ExtractionResult result;
                try {
                    result = extractor.get().extract(forTheAi.subList(from, to));
                } catch (ExtractionException e) {
                    log.warn("AI import {} failed on pages {}-{}: {}", id, from + 1, to, e.getMessage(), e);
                    return Outcome.failed(from == 0 ? e.getMessage() : readUpTo(from, pages.size()) + e.getMessage());
                }
                raw.addAll(ExtractedItems.onUploadPages(result.items(), from, to - from));
                if (!saveProgress(id, to, raw, result)) {
                    return Outcome.failed(INTERRUPTED); // discarded meanwhile: nobody is waiting for the rest
                }
            }
            // The AI's figure boxes are loose (a strip of frame, half a line of text): tightened onto the drawing, so the
            // review, the crop editor and the cut picture all start centred on it.
            List<ExtractedItem> items = FigureTrimmer.tightenAll(ExtractedItems.normalize(raw, pages.size()), pages);
            if (items.isEmpty()) {
                return Outcome.failed(NOTHING_FOUND);
            }
            // No second AI call for EN chapters (it cost a third of an import): the questions follow the automatic
            // links, and "Sugerează capitolele (AI)" on the test asks when the teacher wants it.
            return new Outcome(items, null);
        } catch (Exception e) {
            log.error("AI import {} failed", id, e);
            return Outcome.failed(UNREADABLE);
        }
    }

    static String readUpTo(int pagesRead, int pageCount) {
        return "Am citit " + (pagesRead == 1 ? "pagina 1" : "paginile 1–" + pagesRead) + " din " + pageCount
                + "; „Încearcă din nou” continuă de la pagina " + (pagesRead + 1) + ". ";
    }

    /** A short transaction per batch; {@code false} when the import is no longer ours (discarded, or failed as stuck). */
    private boolean saveProgress(long id, int pagesRead, List<ExtractedItem> raw, ExtractionResult result) {
        Boolean saved = tx.execute(status -> repository.findById(id)
                .filter(ai -> ai.getStatus() == AiImportStatus.RUNNING)
                .map(ai -> {
                    ai.progress(pagesRead, write(raw), result.model(), result.inputTokens(), result.outputTokens(),
                            clock.instant());
                    repository.save(ai);
                    return true;
                }).orElse(false));
        return Boolean.TRUE.equals(saved);
    }

    /** Reads that never finished (the app stopped mid-read) fail, so the teacher can try again. */
    @Transactional
    public int recoverStuck() {
        List<AiImport> stuck = repository.findByStatusAndStartedAtBefore(AiImportStatus.RUNNING,
                clock.instant().minus(STUCK_AFTER));
        stuck.forEach(ai -> ai.fail(INTERRUPTED, clock.instant()));
        repository.saveAll(stuck);
        return stuck.size();
    }

    /** No textbook photo is kept longer than {@code keepPagesDays}: the questions stay, the files go. */
    @Transactional
    public int forgetExpiredPages() {
        List<AiImport> expired = repository.withPagesCreatedBefore(
                clock.instant().minus(Duration.ofDays(properties.keepPagesDays())));
        for (AiImport ai : expired) {
            deleteAfterCommit(pages(ai));
            ai.forgetPages();
        }
        repository.saveAll(expired);
        return expired.size();
    }

    // --- helpers ---

    private Optional<PageExtractor> provider() {
        return extractors.stream().filter(e -> e.provider().equals(properties.provider())).findFirst();
    }

    /** Switched off, the feature does not exist: 404 like any unknown address. */
    private void requireEnabled() {
        if (!properties.enabled()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
    }

    private User teacher(String email) {
        return userRepository.findByEmail(email).orElseThrow(() -> new QuizNotFoundException("User", null));
    }

    /** Another teacher's import gets the same 404 as one that does not exist. */
    private AiImport own(String email, Long id) {
        return repository.findByIdAndTeacherId(id, teacher(email).getId())
                .orElseThrow(() -> new QuizNotFoundException("AiImport", id));
    }

    private Instant startOfToday() {
        return LocalDate.now(clock.withZone(ZONE)).atStartOfDay(ZONE).toInstant();
    }

    private AiImportDto dto(AiImport ai, boolean withItems) {
        List<ExtractedItem> items = ai.getItemsJson() == null
                ? null : ExtractedItems.withMathOptionsIn(parse(ai.getItemsJson(), ITEMS));
        return new AiImportDto(ai.getId(), ai.getStatus(), ai.getPageCount(), ai.hasPages(),
                items == null ? null : items.size(), ai.getError(), ai.getSchoolClassId(), ai.getChapterId(),
                ai.getQuizId(), ai.getCreatedAt(), ai.getFinishedAt(), withItems ? items : null, ai.getReusedFrom(), ai.getPagesRead(),
                ai.readFromTextLayer());
    }

    private List<StoredPage> pages(AiImport ai) {
        return parse(ai.getPageKeys(), PAGES);
    }

    private String write(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (JacksonException e) {
            throw new IllegalStateException("Cannot write AI import JSON", e);
        }
    }

    private <T> T parse(String json, TypeReference<T> type) {
        try {
            return objectMapper.readValue(json, type);
        } catch (JacksonException e) {
            throw new IllegalStateException("Cannot read AI import JSON", e);
        }
    }

    private void deleteAfterCommit(List<StoredPage> pages) {
        if (pages.isEmpty()) {
            return;
        }
        AfterTransaction.afterCommit(() -> pages.forEach(p -> delete(p.key())));
    }

    /** A page stored for an upload that then failed is referenced by nothing: remove it again. */
    private void whenRolledBack(String key) {
        AfterTransaction.ifRolledBack(() -> delete(key));
    }

    private void delete(String key) {
        try {
            fileService.deleteImage(properties.pagesDir(), key);
        } catch (IOException e) {
            log.warn("Could not delete AI import page {}", key, e);
        }
    }
}
