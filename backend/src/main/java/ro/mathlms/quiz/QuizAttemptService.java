package ro.mathlms.quiz;

import ro.mathlms.storage.StorageProperties;
import ro.mathlms.common.AfterTransaction;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import ro.mathlms.audit.AuditLog;
import ro.mathlms.cache.AfterCommitCacheEvictor;
import ro.mathlms.cache.CacheNames;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.enchapter.LessonLinks;
import ro.mathlms.quiz.StudentQuizDtos.AnswerFeedbackDto;
import ro.mathlms.quiz.StudentQuizDtos.AttemptResultDto;
import ro.mathlms.quiz.StudentQuizDtos.AttemptResultViewDto;
import ro.mathlms.quiz.StudentQuizDtos.HintDto;
import ro.mathlms.quiz.StudentQuizDtos.MyAttemptDto;
import ro.mathlms.quiz.StudentQuizDtos.OfferedQuizDto;
import ro.mathlms.quiz.StudentQuizDtos.PhotosDto;
import ro.mathlms.quiz.StudentQuizDtos.ProgressPointDto;
import ro.mathlms.quiz.StudentQuizDtos.QuizPreviewDto;
import ro.mathlms.quiz.StudentQuizDtos.RevealedHintsDto;
import ro.mathlms.quiz.StudentQuizDtos.SavedAnswerDto;
import ro.mathlms.quiz.StudentQuizDtos.StartedAttemptDto;
import ro.mathlms.quiz.StudentQuizDtos.StudentQuizDto;
import ro.mathlms.storage.FileService;
import ro.mathlms.storage.ImageUploadSanitizer;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * The student side of quizzes: browse published quizzes, start (or resume) an attempt, record
 * single-choice answers, and submit. On submit the SINGLE_CHOICE items are graded automatically
 * on the server; OPEN items are left for a teacher (Faza Q7). The correct answer is never sent to
 * the client before grading — see {@link StudentQuizDtos}. Which tests a student may take is {@link OfferedQuizzes};
 * what they are shown of one, {@link StudentQuizViews}.
 */
@Service
public class QuizAttemptService {

    private final QuizItemRepository itemRepository;
    private final QuizOptionRepository optionRepository;
    private final QuizItemHintRepository hintRepository;
    private final QuizAttemptRepository attemptRepository;
    private final ItemResponseRepository responseRepository;
    private final UserRepository userRepository;
    private final AfterCommitCacheEvictor cacheEvictor;
    private final ResultNotifier resultNotifier;
    private final FileService fileService;
    private final AuditLog auditLog;
    private final Clock clock;
    private final String quizPhotosDir;
    private final List<SubmissionListener> submissionListeners;

    /**
     * How long after the deadline a request is still honoured - covers a browser that fires its last save or its
     * auto-submit a moment late (latency, a slow upload). Anything later is rejected; the server's clock decides.
     */
    static final Duration SUBMIT_GRACE = Duration.ofSeconds(30);

    private final QuizItemPartRepository partRepository;
    private final OfferedQuizzes offers;
    private final StudentQuizViews views;
    // „De ce am greșit?" (V70): set by Spring; the unit tests built with `new` go without (no requests, no lessons).
    private ExplanationRequests explanationRequests;

    @Autowired
    void useExplanations(ExplanationRequests explanationRequests, LessonLinks lessonLinks) {
        this.explanationRequests = explanationRequests;
        views.useExplanations(explanationRequests, lessonLinks);
    }

    @Autowired
    void useFlags(ItemFlags itemFlags) {
        views.useFlags(itemFlags);
    }

    public QuizAttemptService(QuizRepository quizRepository, QuizItemRepository itemRepository,
                              QuizOptionRepository optionRepository, QuizItemHintRepository hintRepository,
                              QuizAttemptRepository attemptRepository,
                              ItemResponseRepository responseRepository, UserRepository userRepository,
                              EnrollmentRepository enrollmentRepository, AfterCommitCacheEvictor cacheEvictor,
                              ResultNotifier resultNotifier, FileService fileService, AuditLog auditLog, Clock clock,
                              StorageProperties storage,
                              QuizItemPartRepository partRepository, EnChapterLinks enChapterLinks) {
        this(quizRepository, itemRepository, optionRepository, hintRepository, attemptRepository, responseRepository,
                userRepository, enrollmentRepository, cacheEvictor, resultNotifier, fileService, auditLog, clock,
                storage, partRepository, enChapterLinks, List.of());
    }

    /** ...told on every hand-in ({@link SubmissionListener}: the AI grading's queue). */
    @Autowired
    public QuizAttemptService(QuizRepository quizRepository, QuizItemRepository itemRepository,
                              QuizOptionRepository optionRepository, QuizItemHintRepository hintRepository,
                              QuizAttemptRepository attemptRepository,
                              ItemResponseRepository responseRepository, UserRepository userRepository,
                              EnrollmentRepository enrollmentRepository, AfterCommitCacheEvictor cacheEvictor,
                              ResultNotifier resultNotifier, FileService fileService, AuditLog auditLog, Clock clock,
                              StorageProperties storage,
                              QuizItemPartRepository partRepository, EnChapterLinks enChapterLinks,
                              List<SubmissionListener> submissionListeners) {
        this.submissionListeners = List.copyOf(submissionListeners);
        this.partRepository = partRepository;
        this.auditLog = auditLog;
        this.itemRepository = itemRepository;
        this.optionRepository = optionRepository;
        this.hintRepository = hintRepository;
        this.attemptRepository = attemptRepository;
        this.responseRepository = responseRepository;
        this.userRepository = userRepository;
        this.cacheEvictor = cacheEvictor;
        this.resultNotifier = resultNotifier;
        this.fileService = fileService;
        this.clock = clock;
        this.quizPhotosDir = storage.quizPhotosDir();
        this.offers = new OfferedQuizzes(quizRepository, itemRepository, attemptRepository, responseRepository,
                enrollmentRepository, clock);
        this.views = new StudentQuizViews(quizRepository, itemRepository, optionRepository, hintRepository,
                partRepository, responseRepository, attemptRepository, enChapterLinks);
    }

    /**
     * Published quizzes this student may take: the ones for every student plus the ones assigned
     * to a class they are enrolled in (a student with no classes sees only the first group).
     */
    @Transactional(readOnly = true)
    public List<Quiz> listPublished(String studentEmail) {
        return offers.visibleTo(requireUser(studentEmail));
    }

    /** The quizzes on the student's list, each with the attempts used and whether another one may start. */
    @Transactional(readOnly = true)
    public List<OfferedQuizDto> listOffered(String studentEmail) {
        return offers.offeredTo(requireUser(studentEmail));
    }

    AttemptAllowance allowanceFor(Quiz quiz, User student) {
        return offers.allowanceFor(quiz, student);
    }

    /**
     * The "before you start" summary of a quiz the student may take: item count, total points, time limit, and the test
     * and practice they started and may resume. The same rules as starting it apply - a draft, or another class's quiz,
     * is a 404 (a guessed id must not confirm it exists).
     */
    @Transactional(readOnly = true)
    public QuizPreviewDto getPreview(Long quizId, String studentEmail) {
        return offers.preview(quizId, requireUser(studentEmail));
    }

    /**
     * Starts a fresh attempt at a published quiz, or resumes the student's existing in-progress one,
     * and returns the answer-hidden quiz to fill in.
     */
    @Transactional(noRollbackFor = AttemptLimitException.class)
    public StartedAttemptDto startAttempt(Long quizId, String studentEmail) {
        return startAttempt(quizId, studentEmail, AttemptMode.TEST);
    }

    /**
     * {@link AttemptMode#PRACTICE} needs the quiz to allow it (the teacher's opt-in) and never has a deadline; a
     * student may have one open practice next to one open test, but resumes the one of the mode asked for. A new graded
     * attempt needs one left ({@link AttemptAllowance}); the refusal keeps an overdue attempt handed in on the way here.
     */
    @Transactional(noRollbackFor = AttemptLimitException.class)
    public StartedAttemptDto startAttempt(Long quizId, String studentEmail, AttemptMode mode) {
        User student = requireUser(studentEmail);
        // 404 (not 403) for another class's quiz: a guessed id must not confirm it exists
        Quiz quiz = offers.requireTakeable(quizId, student);
        if (mode == AttemptMode.PRACTICE && !quiz.isPracticeAllowed()) {
            throw new InvalidQuizException("Acest test nu se poate exersa");
        }
        Optional<QuizAttempt> open = attemptRepository
                .findByQuizIdAndStudentIdAndStatusAndMode(quizId, student.getId(), QuizAttemptStatus.IN_PROGRESS, mode);
        if (open.isPresent() && open.get().isOverdue(Instant.now(clock), SUBMIT_GRACE)) {
            // Time ran out before the expiry job got to it: hand it in now (its saved answers count), then start fresh.
            autoSubmitIfOverdue(open.get().getId());
            open = Optional.empty();
        }
        if (open.isEmpty() && mode == AttemptMode.TEST) {
            if (testStillOpen(quizId, student.getId())) { // not one of the app, or it would be resumed
                throw new InvalidQuizException("Ai început acest test pe foaie. Continuă-l de acolo: scanează codul de pe foaie.");
            }
            RetakeBlock blocked = allowanceFor(quiz, student).blockedBy();
            if (blocked != null) {
                throw new AttemptLimitException(blocked);
            }
        }
        QuizAttempt attempt = open.orElseGet(() -> attemptRepository.save(new QuizAttempt(quiz, student, Instant.now(clock), mode)));
        List<ItemResponse> responses = responseRepository.findByAttemptId(attempt.getId());
        // A row that exists only because the student asked for a hint is not an answer: it must not come back as one
        // (its "feedback" would hand over the solution of a question they have not tried).
        EnChapterLinks.Resolved links = attempt.getMode() == AttemptMode.PRACTICE ? views.linksOf(quiz) : null;
        // A result typed for a requirement comes back too, photo or not - but it is not an answer either: alone, it
        // brings no practice feedback (the barem comes with the photo).
        List<SavedAnswerDto> answers = responses.stream()
                .filter(response -> response.isAnswered() || response.hasPartAnswers())
                .map(response -> attempt.getMode() == AttemptMode.PRACTICE && response.isAnswered()
                        ? SavedAnswerDto.from(response, views.feedbackFor(response.getItem(), response, links))
                        : SavedAnswerDto.from(response))
                .toList();
        List<RevealedHintsDto> revealedHints = attempt.getMode() == AttemptMode.PRACTICE
                ? views.revealedHints(responses)
                : List.of();
        return new StartedAttemptDto(attempt.getId(), attempt.getStatus(), views.studentQuiz(quiz, attempt), answers,
                attempt.getDeadlineAt(), Instant.now(clock), attempt.getMode(), revealedHints, focusTracked(attempt));
    }

    /**
     * Whether the student has a graded test open at this quiz, in the app or on a printed sheet, so another cannot start.
     * One whose time ran out is handed in on the way and is not open any more.
     */
    @Transactional
    public boolean testStillOpen(Long quizId, Long studentId) {
        Optional<QuizAttempt> open = attemptRepository.findOpenTest(quizId, studentId);
        if (open.isPresent() && open.get().isOverdue(Instant.now(clock), SUBMIT_GRACE)) {
            autoSubmitIfOverdue(open.get().getId());
            return false;
        }
        return open.isPresent();
    }

    /** The student's own attempts, newest first — the "Încercările mele" list. */
    @Transactional(readOnly = true)
    public List<MyAttemptDto> listMyAttempts(String studentEmail) {
        User student = requireUser(studentEmail);
        List<QuizAttempt> attempts = attemptRepository.findByStudentIdOrderByStartedAtDesc(student.getId());
        Map<Long, Integer> maxScores = maxScores(attempts);
        Instant now = Instant.now(clock);
        return attempts.stream()
                .map(a -> MyAttemptDto.from(a, maxScores.getOrDefault(a.getQuiz().getId(), 0), now))
                .toList();
    }

    /** Each quiz's total points for a list of attempts, in ONE aggregate query (a quiz without items is 0). */
    Map<Long, Integer> maxScores(List<QuizAttempt> attempts) {
        if (attempts.isEmpty()) {
            return Map.of();
        }
        Set<Long> quizIds = attempts.stream().map(a -> a.getQuiz().getId()).collect(Collectors.toSet());
        return itemRepository.sumPointsByQuiz(quizIds).stream()
                .collect(Collectors.toMap(QuizMaxScore::quizId, m -> m.maxScore().intValue()));
    }

    /**
     * The student's graded attempts over time, oldest first, each with its percent of the quiz's maximum
     * score. The maximums come from one aggregate query for all the quizzes involved.
     */
    @Cacheable(cacheNames = CacheNames.PROGRESS, key = "#studentEmail")
    @Transactional(readOnly = true)
    public List<ProgressPointDto> getProgress(String studentEmail) {
        User student = requireUser(studentEmail);
        List<QuizAttempt> graded = attemptRepository
                .findByStudentIdAndStatusAndModeOrderBySubmittedAtAsc(student.getId(), QuizAttemptStatus.GRADED, AttemptMode.TEST);
        if (graded.isEmpty()) {
            return List.of();
        }
        List<Long> quizIds = graded.stream().map(a -> a.getQuiz().getId()).distinct().toList();
        Map<Long, Long> maxByQuiz = itemRepository.sumPointsByQuiz(quizIds).stream()
                .collect(Collectors.toMap(QuizMaxScore::quizId, QuizMaxScore::maxScore));
        return graded.stream().map(attempt -> {
            int max = maxByQuiz.getOrDefault(attempt.getQuiz().getId(), 0L).intValue();
            int score = attempt.getScore() == null ? 0 : attempt.getScore();
            int percent = max == 0 ? 0 : Math.round(score * 100f / max);
            return new ProgressPointDto(attempt.getId(), attempt.getQuiz().getId(), attempt.getQuiz().getTitle(),
                    attempt.getSubmittedAt(), score, max, percent);
        }).collect(Collectors.toCollection(ArrayList::new)); // a plain list: it is what the cache stores
    }

    /**
     * Records (or replaces) the student's choice for one SINGLE_CHOICE item. In a PRACTICE the answer is marked on
     * the spot and the feedback returned; in a graded TEST nothing is revealed (empty) and nothing is graded until submit.
     */
    @Transactional
    public Optional<AnswerFeedbackDto> saveResponse(Long attemptId, Long itemId, Long optionId, String studentEmail) {
        return saveResponse(attemptId, itemId, optionId, null, null, studentEmail);
    }

    /**
     * ...from a browser that queues unsent answers ({@code clientId} + its counter {@code clientSeq}): an older retry
     * arriving after a newer answer is ignored, and still answered with success, so the browser stops retrying it.
     */
    @Transactional
    public Optional<AnswerFeedbackDto> saveResponse(Long attemptId, Long itemId, Long optionId, java.util.UUID clientId,
                                                    Long clientSeq, String studentEmail) {
        return saveResponse(attemptId, itemId, optionId, clientId, clientSeq, null, studentEmail);
    }

    /**
     * ...with how sure the student said they were of it (V117). Kept only on an attempt with no clock: a timed test
     * never asks, so whatever arrives there is dropped. It is never part of the grade.
     */
    @Transactional
    public Optional<AnswerFeedbackDto> saveResponse(Long attemptId, Long itemId, Long optionId, java.util.UUID clientId,
                                                    Long clientSeq, Confidence confidence, String studentEmail) {
        QuizAttempt attempt = requireOwnedInProgress(attemptId, studentEmail);
        requireTimeLeft(attempt);
        QuizItem item = itemRepository.findById(itemId)
                .orElseThrow(() -> new QuizNotFoundException("QuizItem", itemId));
        if (!item.getQuiz().getId().equals(attempt.getQuiz().getId())) {
            throw InvalidQuizException.notInThisTest();
        }
        if (item.getType() != QuizItemType.SINGLE_CHOICE) {
            throw new InvalidQuizException("Întrebarea nu are variante de răspuns.");
        }
        QuizOption option = optionRepository.findById(optionId)
                .orElseThrow(() -> new QuizNotFoundException("QuizOption", optionId));
        if (!option.getItem().getId().equals(itemId)) {
            throw new InvalidQuizException("Varianta nu aparține acestei întrebări.");
        }
        ItemResponse response = responseRepository.findByAttemptIdAndItemId(attemptId, itemId)
                .orElseGet(() -> new ItemResponse(attempt, item));
        boolean applied = response.answerSingleChoice(option, clientId, clientSeq,
                attempt.getDeadlineAt() == null ? confidence : null);
        if (applied && attempt.getMode() == AttemptMode.PRACTICE) {
            response.gradeAuto(option.isCorrect(), option.isCorrect() ? item.getPoints() : 0);
        }
        if (applied) {
            responseRepository.save(response);
        }
        return attempt.getMode() == AttemptMode.PRACTICE
                ? Optional.of(views.feedbackFor(item, response, views.linksOf(attempt.getQuiz())))
                : Optional.empty();
    }

    /**
     * Records (or, when blank, takes back) the number typed for a NUMERIC item, with the same queue rule and the same
     * practice feedback as a choice. Whatever is typed is kept as written: only marking decides whether it is a number.
     */
    @Transactional
    public Optional<AnswerFeedbackDto> saveNumericResponse(Long attemptId, Long itemId, String value,
                                                           java.util.UUID clientId, Long clientSeq, String studentEmail) {
        QuizAttempt attempt = requireOwnedInProgress(attemptId, studentEmail);
        requireTimeLeft(attempt);
        QuizItem item = itemRepository.findById(itemId)
                .orElseThrow(() -> new QuizNotFoundException("QuizItem", itemId));
        if (!item.getQuiz().getId().equals(attempt.getQuiz().getId())) {
            throw InvalidQuizException.notInThisTest();
        }
        if (item.getType() != QuizItemType.NUMERIC) {
            throw new InvalidQuizException("La această întrebare răspunsul nu este un număr.");
        }
        ItemResponse response = responseRepository.findByAttemptIdAndItemId(attemptId, itemId)
                .orElseGet(() -> new ItemResponse(attempt, item));
        boolean applied = response.answerNumeric(value, clientId, clientSeq);
        if (applied && attempt.getMode() == AttemptMode.PRACTICE) {
            boolean right = isRight(item, response);
            response.gradeAuto(right, right ? item.getPoints() : 0);
        }
        if (applied) {
            responseRepository.save(response);
        }
        return attempt.getMode() == AttemptMode.PRACTICE
                ? Optional.of(views.feedbackFor(item, response, views.linksOf(attempt.getQuiz())))
                : Optional.empty();
    }

    /**
     * Records the final results typed for an OPEN problem's requirements, next to its photos: the whole set, by part id
     * (a requirement left out or blank has none any more), with the same queue rule as a choice. Nothing is marked and
     * nothing comes back, in a practice either: the result is only compared with the barem's for the teacher who grades
     * the photo ({@link ResultCheck}), and for the student once the barem is theirs to see.
     */
    @Transactional
    public void savePartAnswers(Long attemptId, Long itemId, Map<Long, String> values, java.util.UUID clientId,
                                Long clientSeq, String studentEmail) {
        QuizAttempt attempt = requireOwnedInProgress(attemptId, studentEmail);
        requireTimeLeft(attempt);
        QuizItem item = itemRepository.findById(itemId)
                .orElseThrow(() -> new QuizNotFoundException("QuizItem", itemId));
        if (!item.getQuiz().getId().equals(attempt.getQuiz().getId())) {
            throw InvalidQuizException.notInThisTest();
        }
        if (item.getType() != QuizItemType.OPEN) {
            throw new InvalidQuizException("Rezultatul se scrie doar la problemele cu cerințe a), b).");
        }
        List<QuizItemPart> parts = partRepository.findByItemIdOrderByPosition(itemId);
        ItemResponse response = responseRepository.findByAttemptIdAndItemId(attemptId, itemId)
                .orElseGet(() -> new ItemResponse(attempt, item));
        boolean applied;
        try {
            applied = response.answerParts(parts, values, clientId, clientSeq);
        } catch (IllegalArgumentException e) { // a requirement of another problem, or one that asks for no result
            throw new InvalidQuizException("Această cerință nu are un rezultat de tastat.");
        }
        if (applied) {
            responseRepository.save(response);
        }
    }

    /** Whether an auto-graded answer is right; no answer never is. */
    private static boolean isRight(QuizItem item, ItemResponse response) {
        if (response == null) {
            return false;
        }
        if (item.getType() == QuizItemType.NUMERIC) {
            return NumericAnswer.same(item.getNumericAnswer(), response.getNumericAnswer());
        }
        return response.getSelectedOption() != null && response.getSelectedOption().isCorrect();
    }

    /** {@link #uploadOpenPhoto(Long, Long, MultipartFile, Long, String)} for a new page. */
    @Transactional
    public PhotosDto uploadOpenPhoto(Long attemptId, Long itemId, MultipartFile file, String studentEmail) {
        return uploadOpenPhoto(attemptId, itemId, file, null, studentEmail);
    }

    /**
     * S2: adds one page of the rezolvare to an OPEN item's answer (at most {@link ItemResponse#MAX_PHOTOS}), or puts it
     * in the place of the page {@code replaces} (a photo taken again). The correct/points stay null — a teacher grades
     * it later. In a PRACTICE the barem comes back to compare with; in a graded TEST only the photo ids do. A failed
     * transaction removes the file it just stored.
     */
    @Transactional
    public PhotosDto uploadOpenPhoto(Long attemptId, Long itemId, MultipartFile file, Long replaces,
                                     String studentEmail) {
        QuizAttempt attempt = requireOwnedInProgress(attemptId, studentEmail);
        requireTimeLeft(attempt);
        QuizItem item = itemRepository.findById(itemId)
                .orElseThrow(() -> new QuizNotFoundException("QuizItem", itemId));
        if (!item.getQuiz().getId().equals(attempt.getQuiz().getId())) {
            throw InvalidQuizException.notInThisTest();
        }
        if (item.getType() != QuizItemType.OPEN) {
            throw new InvalidQuizException("Pozele se trimit doar la problemele cu rezolvare.");
        }
        requireImage(file);

        ItemResponse response = responseRepository.findByAttemptIdAndItemId(attemptId, itemId)
                .orElseGet(() -> new ItemResponse(attempt, item));
        // A page of this answer only; one that is gone (taken off in another tab, a request sent twice) makes it a new page.
        boolean retaken = replaces != null && response.photoKey(replaces).isPresent();
        if (!retaken && response.getPhotos().size() >= ItemResponse.MAX_PHOTOS) {
            throw new InvalidQuizException("Ai deja " + ItemResponse.MAX_PHOTOS
                    + " poze la această întrebare. Șterge una ca să adaugi alta.");
        }
        // Checked by content, re-encoded without EXIF/GPS (only after the cheap refusals: decoding is the costly part).
        MultipartFile cleanImage = ImageUploadSanitizer.sanitize(file, ImageUploadSanitizer.STUDENT_PHOTO_MAX_BYTES);
        String stored;
        try {
            stored = fileService.uploadImage(quizPhotosDir, cleanImage);
        } catch (IOException e) {
            throw new UncheckedIOException("Could not store the photo", e);
        }
        deleteFileIfRolledBack(stored);
        if (retaken) {
            deleteFileAfterCommit(response.retakePhoto(replaces, stored));
        } else {
            response.addPhoto(stored, Instant.now(clock));
        }
        responseRepository.saveAndFlush(response); // the new photo's id is part of the answer

        return new PhotosDto(response.photoIds(), attempt.getMode() == AttemptMode.PRACTICE
                ? views.feedbackFor(item, response, views.linksOf(attempt.getQuiz())) : null);
    }

    /**
     * S2: takes one page off the answer while the attempt is still open (the same deadline as adding one). Another
     * student's attempt, or a photo of another answer, is the same 404 as one that does not exist. The file goes once
     * the deletion is committed.
     */
    @Transactional
    public PhotosDto deleteOpenPhoto(Long attemptId, Long itemId, Long photoId, String studentEmail) {
        QuizAttempt attempt = requireOwnedInProgress(attemptId, studentEmail);
        requireTimeLeft(attempt);
        ItemResponse response = responseRepository.findByAttemptIdAndItemId(attemptId, itemId)
                .orElseThrow(() -> new QuizNotFoundException("ResponsePhoto", photoId));
        String key = response.removePhoto(photoId)
                .orElseThrow(() -> new QuizNotFoundException("ResponsePhoto", photoId));
        responseRepository.save(response);
        deleteFileAfterCommit(key);
        return new PhotosDto(response.photoIds(), null);
    }

    /** A file stored for a request whose transaction then fails is referenced by nothing: remove it again. */
    private void deleteFileIfRolledBack(String key) {
        AfterTransaction.ifRolledBack(() -> deleteQuietly(key));
    }

    /** Deletes a removed photo's file only once the removal is committed (a rollback keeps the row - and its file). */
    private void deleteFileAfterCommit(String key) {
        AfterTransaction.afterCommit(() -> deleteQuietly(key));
    }

    private void deleteQuietly(String key) {
        try {
            fileService.deleteImage(quizPhotosDir, key);
        } catch (IOException ignored) {
            // A leftover file is not worth failing the request for.
        }
    }

    /**
     * Hands the attempt in. Every SINGLE_CHOICE response is auto-graded (correct earns the item's
     * points, anything else zero). If the quiz has no OPEN items the attempt is fully graded and its
     * final score set; otherwise it stays SUBMITTED until a teacher scores the open items.
     */
    @Transactional
    public AttemptResultDto submit(Long attemptId, String studentEmail) {
        // Not time-checked on purpose: after the deadline the answers can no longer change, so handing in what was
        // saved in time is exactly right (and it is what the browser does when the countdown reaches zero).
        QuizAttempt attempt = requireOwnedInProgress(attemptId, studentEmail);
        return finishSubmission(attempt);
    }

    /** Ids of in-progress attempts whose time (plus grace) has run out - the expiry job's work list. */
    @Transactional(readOnly = true)
    public List<Long> findOverdueAttemptIds() {
        return attemptRepository.findOverdueIds(Instant.now(clock).minus(SUBMIT_GRACE));
    }

    /**
     * Hands in one overdue attempt on the student's behalf. Re-checks under the row lock, so a student who submitted
     * a moment earlier (or a second app instance running the same job) makes this a harmless no-op.
     */
    @Transactional
    public void autoSubmitIfOverdue(Long attemptId) {
        attemptRepository.findByIdForUpdate(attemptId)
                .filter(a -> a.getStatus() == QuizAttemptStatus.IN_PROGRESS)
                .filter(a -> a.isOverdue(Instant.now(clock), SUBMIT_GRACE))
                .ifPresent(attempt -> {
                    finishSubmission(attempt);
                    attemptRepository.saveAndFlush(attempt); // flushed now: a fresh attempt may be inserted right after
                });
    }

    /** Grades the SINGLE_CHOICE items and hands the attempt in; shared by the student's submit and the auto-submit. */
    private AttemptResultDto finishSubmission(QuizAttempt attempt) {
        Long attemptId = attempt.getId();
        List<QuizItem> items = itemRepository.findByQuizIdOrderByPosition(attempt.getQuiz().getId());
        Map<Long, ItemResponse> byItem = responseRepository.findByAttemptId(attemptId).stream()
                .collect(Collectors.toMap(r -> r.getItem().getId(), Function.identity()));

        int autoScore = 0;
        int autoMaxScore = 0;
        boolean hasOpenItems = false;
        for (QuizItem item : items) {
            if (item.getType() == QuizItemType.OPEN) {
                hasOpenItems = true;
                continue;
            }
            autoMaxScore += item.getPoints();
            ItemResponse response = byItem.get(item.getId());
            boolean correct = isRight(item, response);
            int awarded = correct ? item.getPoints() : 0;
            if (response != null) {
                response.gradeAuto(correct, awarded);
                responseRepository.save(response);
            }
            autoScore += awarded;
        }

        attempt.submit();
        if (attempt.getMode() == AttemptMode.PRACTICE) {
            attempt.completePractice(); // never marked: no score, no cache to drop, nobody to email
        } else if (!hasOpenItems) {
            attempt.markGraded(autoScore);
            evictGradingCaches(attempt);
        }
        attemptRepository.save(attempt);
        if (attempt.getMode() == AttemptMode.TEST) {
            submissionListeners.forEach(listener -> listener.submitted(attempt, items, byItem));
        }
        return new AttemptResultDto(attempt.getId(), attempt.getStatus(),
                autoScore, autoMaxScore, attempt.getScore());
    }

    /**
     * The student's own graded attempt (Q8). Available once submitted: right or wrong per question, the points and the
     * teacher's comments. The answer key - right option, numeric answer, barem of the question and of its requirements,
     * the note on a wrong option - only once the student cannot hand the test in again ({@link AnswerKeys}); a practice
     * shows it always (each of its answers gave it away). OPEN items show their teacher-awarded points once the
     * grade is final (null before, also on a reopened paper). Questions and option letters follow this attempt's
     * displayed order. Only the owner may view it: anyone else's attempt is the same 404 as one that does not exist (a
     * guessed id must not confirm that the attempt is there).
     */
    @Transactional(readOnly = true)
    public AttemptResultViewDto getResult(Long attemptId, String studentEmail) {
        return views.result(attemptId, studentEmail);
    }

    /** The lesson under the teacher's explanation of the wrong option chosen; null = none. */
    LessonLinks.LessonLinkDto mistakeLesson(ItemResponse response) {
        return views.mistakeLesson(response);
    }

    /**
     * S3: the student opened their result, so it is no longer "Nou". Only their own attempt (anyone else's is the same
     * 404 as one that does not exist); a result still waiting for the teacher stays new for when it is graded.
     */
    @Transactional
    public void markResultSeen(Long attemptId, String studentEmail) {
        QuizAttempt attempt = attemptRepository.findByIdForUpdate(attemptId)
                .filter(a -> a.getStudent().getEmail().equals(studentEmail))
                .orElseThrow(() -> new QuizNotFoundException("QuizAttempt", attemptId));
        attempt.markResultSeen(Instant.now(clock));
    }

    /** {@link #getResult} for the student's parent, with when they confirmed it. The caller checked whose child it is. */
    @Transactional(readOnly = true)
    public AttemptResultViewDto getResultForParent(Long attemptId, String studentEmail) {
        AttemptResultViewDto result = views.result(attemptId, studentEmail);
        return result.withParentSeenAt(attemptRepository.findById(attemptId).map(QuizAttempt::getParentSeenAt).orElse(null));
    }

    /** „Am văzut” on this student's final grade; anything not finally graded (or a practice) is refused. */
    @Transactional
    public void confirmSeenByParent(Long attemptId, String studentEmail) {
        QuizAttempt attempt = attemptRepository.findByIdForUpdate(attemptId)
                .filter(a -> a.getStudent().getEmail().equals(studentEmail))
                .orElseThrow(() -> new QuizNotFoundException("QuizAttempt", attemptId));
        if (attempt.getMode() != AttemptMode.TEST || attempt.getStatus() != QuizAttemptStatus.GRADED) {
            throw new InvalidQuizException("Lucrarea nu are încă nota finală.");
        }
        attempt.confirmSeenByParent(Instant.now(clock));
    }

    /** 7.3: the attempt's questions as the student sees them (a paper attempt: in its printed variant's order). */
    @Transactional(readOnly = true)
    public StudentQuizDto studentQuizOf(QuizAttempt attempt) {
        return views.studentQuiz(attempt.getQuiz(), attempt);
    }

    private QuizAttempt requireOwnedInProgress(Long attemptId, String studentEmail) {
        // Another student's attempt is the same 404 as one that does not exist: a guessed id confirms nothing.
        QuizAttempt attempt = attemptRepository.findByIdForUpdate(attemptId)
                .filter(a -> a.getStudent().getEmail().equals(studentEmail))
                .orElseThrow(() -> new QuizNotFoundException("QuizAttempt", attemptId));
        if (attempt.getStatus() != QuizAttemptStatus.IN_PROGRESS) {
            throw new InvalidQuizException("Testul a fost deja predat.");
        }
        return attempt;
    }

    /**
     * Reveals hint {@code number} (1-based) of an item to a student PRACTISING. Hints come one at a time and in order
     * (asking again for one already shown just returns it), cost nothing, and the furthest one reached is recorded on the
     * student's response. A graded test never gives hints.
     */
    @Transactional
    public HintDto revealHint(Long attemptId, Long itemId, int number, String studentEmail) {
        QuizAttempt attempt = requireOwnedInProgress(attemptId, studentEmail);
        if (attempt.getMode() != AttemptMode.PRACTICE) {
            throw new InvalidQuizException("Indiciile sunt disponibile doar la exersare");
        }
        QuizItem item = itemRepository.findById(itemId)
                .orElseThrow(() -> new QuizNotFoundException("QuizItem", itemId));
        if (!item.getQuiz().getId().equals(attempt.getQuiz().getId())) {
            throw InvalidQuizException.notInThisTest();
        }
        List<QuizItemHint> hints = hintRepository.findByItemIdOrderByPosition(itemId);
        if (number < 1 || number > hints.size()) {
            throw new InvalidQuizException("Nu există acest indiciu");
        }
        ItemResponse response = responseRepository.findByAttemptIdAndItemId(attemptId, itemId)
                .orElseGet(() -> new ItemResponse(attempt, item));
        if (number > response.getHintsUsed() + 1) {
            throw new InvalidQuizException("Indiciile se dezvăluie pe rând");
        }
        response.revealHint(number);
        responseRepository.save(response);
        return new HintDto(number, hints.get(number - 1).getText(), hints.size());
    }

    private void requireTimeLeft(QuizAttempt attempt) {
        if (attempt.isOverdue(Instant.now(clock), SUBMIT_GRACE)) {
            throw new AttemptExpiredException();
        }
    }

    private static void requireImage(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new InvalidQuizException("Alege o poză.");
        }
        if (file.getSize() > ImageUploadSanitizer.STUDENT_PHOTO_MAX_BYTES) {
            throw new InvalidQuizException("Poza e prea mare (maxim 8 MB).");
        }
    }

    private User requireUser(String email) {
        return userRepository.findByEmail(email)
                .orElseThrow(() -> new QuizAccessException("Unknown user " + email));
    }
    /**
     * A student's own uploaded photo, in any state of the attempt (to see it while working and on the result).
     * Somebody else's attempt is a 404 - the same answer as an id that does not exist.
     */
    @Transactional(readOnly = true)
    public Resource getOwnPhoto(Long attemptId, Long itemId, Long photoId, String studentEmail) {
        attemptRepository.findById(attemptId)
                .filter(a -> a.getStudent().getEmail().equals(studentEmail))
                .orElseThrow(() -> new QuizNotFoundException("QuizAttempt", attemptId));
        return getOpenPhotoResource(attemptId, itemId, photoId);
    }

    /** One page of an answer, for the teacher (and, through {@link #getOwnPhoto}, its student). Unknown = 404. */
    @Transactional(readOnly = true)
    public Resource getOpenPhotoResource(Long attemptId, Long itemId, Long photoId) {
        String key = responseRepository.findByAttemptIdAndItemId(attemptId, itemId)
                .flatMap(response -> response.photoKey(photoId))
                .orElseThrow(() -> new QuizNotFoundException("ResponsePhoto", photoId));
        try {
            return fileService.loadImage(quizPhotosDir, key);
        } catch (IOException e) {
            throw new UncheckedIOException("Nu am putut citi poza", e);
        }
    }

    /** The requirements a), b)... of each item of a quiz, by item id (most items have none). */
    Map<Long, List<QuizItemPart>> partsOf(List<QuizItem> items) {
        return views.partsOf(items);
    }

    /** The options of each item of a quiz, by item id, in one query. */
    Map<Long, List<QuizOption>> optionsOf(List<QuizItem> items) {
        return views.optionsOf(items);
    }

    /**
     * Everything that follows an attempt becoming GRADED, inside the grading transaction: the cached progress
     * and statistics are dropped (after the commit) and the "result is ready" emails are queued in the outbox
     * (committed atomically with the grade).
     */
    void evictGradingCaches(QuizAttempt attempt) {
        dropGradeCaches(attempt);
        resultNotifier.resultGraded(attempt);
    }

    void dropGradeCaches(QuizAttempt attempt) {
        cacheEvictor.evict(CacheNames.PROGRESS, attempt.getStudent().getEmail());
        cacheEvictor.evict(CacheNames.QUIZ_STATS, attempt.getQuiz().getId());
    }

    /** Students waiting for „De ce am greșit?", per option of a quiz (none when explanations are off). */
    Map<Long, Integer> waitingExplanations(Long quizId) {
        return explanationRequests == null ? Map.of() : explanationRequests.countsForQuiz(quizId);
    }

    /** A graded test of a quiz that counts how often it is left (V91); a practice never counts. */
    static boolean focusTracked(QuizAttempt attempt) {
        return attempt.getMode() == AttemptMode.TEST && attempt.getQuiz().isTrackFocusLoss();
    }

    /**
     * 3.4: the student left the running test (another tab or app). Counted only where the quiz tracks it; otherwise a
     * no-op, so the page can always say it. Returns the count so far (0 when not counted).
     */
    @Transactional
    public int focusLost(Long attemptId, String studentEmail) {
        QuizAttempt attempt = requireOwnedInProgress(attemptId, studentEmail);
        if (!focusTracked(attempt)) {
            return 0;
        }
        int count = attempt.loseFocus();
        attemptRepository.save(attempt);
        return count;
    }

    /**
     * The option's letter as printed on a paper test - a), b), c)... by its place among the item's options (ordered
     * by position), so "răspunsul b" means the same thing on screen, on paper and in the barem. Null if not found.
     */
    static String letterOf(List<QuizOption> options, QuizOption option) {
        for (int i = 0; i < options.size(); i++) {
            if (Objects.equals(options.get(i).getId(), option.getId())) {
                return String.valueOf((char) ('a' + i));
            }
        }
        return null;
    }
}
