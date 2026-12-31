package ro.mathlms.quiz;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.audit.AuditAction;
import ro.mathlms.audit.AuditEvent;
import ro.mathlms.audit.AuditLog;
import ro.mathlms.audit.AuditText;
import ro.mathlms.cache.AfterCommitCacheEvictor;
import ro.mathlms.cache.CacheNames;
import ro.mathlms.common.VideoLink;
import ro.mathlms.content.RoCount;
import ro.mathlms.quiz.QuizDtos.ItemDto;
import ro.mathlms.teaching.TeacherScope;

/**
 * Editing one test's questions: adding (one or a batch), changing, the barem and EN chapters, the explanation of a
 * wrong option, deleting and restoring. Split from {@link QuizAdminService}, which keeps the tests themselves
 * (create, settings, publish, copy, templates, delete) and the checks both use (the lock on a taken test, the chapter
 * that fits a class, the score caches, the journal line of a question).
 */
@Service
public class QuizItemService {

    private final QuizItemRepository itemRepository;
    private final QuizOptionRepository optionRepository;
    private final QuizItemHintRepository hintRepository;
    private final QuizItemPartRepository partRepository;
    private final EnChapterLinks enChapterLinks;
    private final AfterCommitCacheEvictor cacheEvictor;
    private final AuditLog auditLog;
    private final TeacherScope scope;
    private final java.time.Clock clock;
    private final QuizAdminService admin;

    public QuizItemService(QuizItemRepository itemRepository, QuizOptionRepository optionRepository,
                           QuizItemHintRepository hintRepository, QuizItemPartRepository partRepository,
                           EnChapterLinks enChapterLinks, AfterCommitCacheEvictor cacheEvictor, AuditLog auditLog,
                           TeacherScope scope, java.time.Clock clock, QuizAdminService admin) {
        this.itemRepository = itemRepository;
        this.optionRepository = optionRepository;
        this.hintRepository = hintRepository;
        this.partRepository = partRepository;
        this.enChapterLinks = enChapterLinks;
        this.cacheEvictor = cacheEvictor;
        this.auditLog = auditLog;
        this.scope = scope;
        this.clock = clock;
        this.admin = admin;
    }

    @Transactional
    public ItemDto addItem(Long quizId, ItemRequest request) {
        Quiz quiz = admin.getQuiz(quizId);
        admin.requireNotTaken(quiz, "nu mai poți adăuga întrebări");
        Added added = insertItem(quiz, request);
        admin.dropScoreCaches();
        List<QuizItem> quizItems = itemRepository.findByQuizIdOrderByPosition(quizId);
        if (admin.seenByStudents(quiz)) {
            admin.recordQuestion(AuditAction.QUESTION_ADDED, added.item(), QuestionNumbers.of(added.item(), quizItems),
                    added.item().getPoints() + " p");
        }
        return ItemDto.from(added.item(), added.options(), added.hints(), added.parts(), enChapterLinks.resolve(quizItems));
    }

    /**
     * Fills a new test with its questions at once (the AI import): nothing is sent back, so the links are worked out
     * once at the end, not per question. An EN chapter chosen for a question that is just the default for its place is
     * dropped back to automatic - the AI proposes it, and pinned it would no longer follow the automatic links.
     */
    @Transactional
    public void addItems(Long quizId, List<ItemRequest> requests) {
        Quiz quiz = admin.getQuiz(quizId);
        admin.requireNotTaken(quiz, "nu mai poți adăuga întrebări");
        List<QuizItemPart> parts = new java.util.ArrayList<>();
        for (ItemRequest request : requests) {
            parts.addAll(insertItem(quiz, request).parts());
        }
        admin.dropScoreCaches();
        releaseDefaultEnChapters(itemRepository.findByQuizIdOrderByPosition(quizId), parts);
    }

    private record Added(QuizItem item, List<QuizOption> options, List<QuizItemHint> hints, List<QuizItemPart> parts) {
    }

    /** One question with its options, hints and requirements, checked before anything is written. */
    private Added insertItem(Quiz quiz, ItemRequest request) {
        requireValidHints(request.hints()); // before anything is written
        requireValidParts(request);
        requireNumber(request);
        String videoId = videoOf(request);
        QuizItem fresh = new QuizItem(
                quiz, request.position(), request.type(), request.statement(),
                pointsOf(request), request.solution());
        fresh.tagChapter(admin.chapterFitting(request.chapterId(), quiz.getSchoolClass(), null));
        fresh.pointToEnChapter(enChapter(request.enChapterId()));
        fresh.placeInSection(request.section());
        fresh.explainOnVideo(videoId);
        fresh.requireImage(Boolean.TRUE.equals(request.imageRequired()));
        if (request.type() == QuizItemType.NUMERIC) {
            fresh.expectNumber(request.numericAnswer());
        }
        QuizItem item = itemRepository.save(fresh);
        return new Added(item, saveOptionsIfSingleChoice(item, request), saveHints(item, request.hints()),
                saveParts(item, request.parts()));
    }

    /**
     * Back to automatic wherever the chosen chapter is the one automatic would give anyway. The requirements are
     * checked against their problem's link, which does not move: a problem is only released when it points at its
     * default already.
     */
    private void releaseDefaultEnChapters(List<QuizItem> quizItems, List<QuizItemPart> parts) {
        EnChapterLinks.Resolved links = enChapterLinks.resolve(quizItems);
        for (QuizItemPart part : parts) {
            if (part.getEnChapter() != null
                    && part.getEnChapter().getId().equals(EnChapterLinks.idOf(links.partDefault(part)))) {
                part.pointToEnChapter(null);
            }
        }
        for (QuizItem item : quizItems) {
            if (item.getEnChapter() != null
                    && item.getEnChapter().getId().equals(EnChapterLinks.idOf(links.itemDefault(item)))) {
                item.pointToEnChapter(null);
            }
        }
    }

    @Transactional
    public ItemDto updateItem(Long itemId, ItemRequest request) {
        QuizItem item = admin.getItem(itemId);
        // Asked once, under the lock: "taken" decides whether the options may be replaced wholesale below.
        boolean taken = admin.attemptsLocked(item.getQuiz().getId()) > 0;
        if (item.getType() != request.type()) {
            // Only on a draft nobody took: no answer points at its options yet, and options, requirements and the right
            // answer are replaced wholesale below anyway. The statement, points and hints stay as sent.
            if (item.getQuiz().getStatus() != QuizStatus.DRAFT || taken) {
                throw new InvalidQuizException(
                        "Tipul întrebării se poate schimba doar cât testul e ciornă și nu l-a dat încă niciun elev.");
            }
            item.changeType(request.type());
        }
        requireValidHints(request.hints());
        requireValidParts(request);
        requireNumber(request);
        String videoId = videoOf(request);
        boolean journalled = admin.seenByStudents(item.getQuiz());
        ItemSnapshot before = journalled ? snapshot(item) : null;
        // The chapter tag is bookkeeping for the mastery map, not part of the grade: it may change even once taken.
        item.tagChapter(admin.chapterFitting(request.chapterId(), item.getQuiz().getSchoolClass(), item.getChapter()));
        item.pointToEnChapter(enChapter(request.enChapterId())); // where to revise: allowed even once taken
        item.explainOnVideo(videoId); // like the barem's text: allowed even once taken
        item.placeInSection(request.section()); // layout only, like the chapter tag: allowed even once taken
        List<QuizOption> options;
        List<QuizItemPart> parts;
        if (taken) {
            // Students' answers point at these options and their grades at these points: only texts may change.
            options = correctTextsInPlace(item, request);
            parts = correctPartTextsInPlace(item, request);
            if (item.getType() == QuizItemType.NUMERIC) {
                if (!NumericAnswer.same(item.getNumericAnswer(), request.numericAnswer())) {
                    throw new QuizInUseException("Testul „" + item.getQuiz().getTitle() + "” a fost deja dat de elevi: "
                            + "răspunsul corect se schimbă din Statistici, ca să se recalculeze notele.");
                }
                item.expectNumber(request.numericAnswer()); // the same value, written another way
            }
            item.update(request.position(), request.statement(), item.getPoints(), request.solution());
            itemRepository.save(item);
        } else {
            item.update(request.position(), request.statement(), pointsOf(request), request.solution());
            if (item.getType() == QuizItemType.NUMERIC) {
                item.expectNumber(request.numericAnswer());
            }
            itemRepository.save(item);
            // Replace options and requirements wholesale.
            optionRepository.deleteByItemId(itemId);
            options = saveOptionsIfSingleChoice(item, request);
            partRepository.deleteByItemId(itemId);
            parts = saveParts(item, request.parts());
        }
        hintRepository.deleteByItemId(itemId); // hints are replaced wholesale too
        List<QuizItemHint> hints = saveHints(item, request.hints());
        admin.dropScoreCaches();
        if (journalled) {
            String changes = before.changesTo(snapshot(item, options, hints, parts));
            if (changes != null) { // re-saved unchanged (e.g. only moved): not worth a row
                admin.recordQuestion(AuditAction.QUESTION_UPDATED, item, before.number(), changes);
            }
        }
        return ItemDto.from(item, options, hints, parts,
                linksOf(itemRepository.findByQuizIdOrderByPosition(item.getQuiz().getId())));
    }

    /**
     * Saves the barem the teacher kept from the AI's reading of the official barem, all questions in one transaction:
     * the right option of a grilă, the barem of an open question and of its requirements. Once students took the test
     * the right option can no longer change (their grile were marked against it) - the texts still can. Each changed
     * question of a test students see is journalled like an edit. A question or requirement of another test is not
     * found.
     */
    @Transactional
    public void applyBarem(Long quizId, List<BaremApply.ItemBarem> entries) {
        Quiz quiz = admin.getQuiz(quizId);
        boolean taken = admin.attemptsLocked(quizId) > 0;
        boolean journalled = admin.seenByStudents(quiz);
        List<QuizItem> ordered = itemRepository.findByQuizIdOrderByPosition(quizId);
        Map<Long, QuizItem> items = ordered.stream().collect(Collectors.toMap(QuizItem::getId, Function.identity()));
        for (BaremApply.ItemBarem entry : entries) {
            QuizItem item = items.get(entry.itemId());
            if (item == null) {
                throw new QuizNotFoundException("QuizItem", entry.itemId());
            }
            ItemSnapshot before = journalled ? snapshot(item) : null;
            List<QuizOption> options = optionRepository.findByItemIdOrderByPosition(item.getId());
            if (entry.correctOptionId() != null) {
                if (item.getType() != QuizItemType.SINGLE_CHOICE
                        || options.stream().noneMatch(o -> o.getId().equals(entry.correctOptionId()))) {
                    throw new InvalidQuizException("Varianta aleasă nu e a acestei întrebări.");
                }
                boolean changes = options.stream().anyMatch(o -> o.isCorrect() != o.getId().equals(entry.correctOptionId()));
                if (changes && taken) {
                    throw new QuizInUseException("Testul „" + quiz.getTitle() + "” a fost deja dat de elevi: varianta "
                            + "corectă a întrebării " + QuestionNumbers.of(item, ordered)
                            + " nu se mai poate schimba de aici: o schimbi din Statistici, ca să se recalculeze notele. "
                            + "Baremul scris se poate salva în continuare.");
                }
                options.forEach(o -> o.markCorrect(o.getId().equals(entry.correctOptionId())));
                optionRepository.saveAll(options);
            }
            if (entry.barem() != null) {
                String barem = entry.barem().isBlank() ? null : entry.barem().strip();
                item.update(item.getPosition(), item.getStatement(), item.getPoints(), barem);
                itemRepository.save(item);
            }
            List<QuizItemPart> parts = partRepository.findByItemIdOrderByPosition(item.getId());
            for (BaremApply.PartBarem partBarem : entry.parts() == null ? List.<BaremApply.PartBarem>of() : entry.parts()) {
                QuizItemPart part = parts.stream().filter(p -> p.getId().equals(partBarem.partId())).findFirst()
                        .orElseThrow(() -> new QuizNotFoundException("QuizItemPart", partBarem.partId()));
                if (partBarem.barem() != null) {
                    part.update(part.getStatement(), partBarem.barem().isBlank() ? null : partBarem.barem().strip());
                    partRepository.save(part);
                }
            }
            if (journalled) {
                String changes = before.changesTo(snapshot(item, options,
                        hintRepository.findByItemIdOrderByPosition(item.getId()), parts));
                if (changes != null) {
                    admin.recordQuestion(AuditAction.QUESTION_UPDATED, item, before.number(), changes + " (din barem)");
                }
            }
        }
        admin.dropScoreCaches();
    }

    /**
     * Sets the EN chapter of several questions (and requirements) of one test at once - what the teacher kept of the
     * AI's proposals. Allowed even once the test was taken: it only says where to revise. One journal row says how many
     * changed. A question or requirement of another test is not found.
     */
    @Transactional
    public void assignEnChapters(Long quizId, List<EnChapterAssignments.ItemAssignment> assignments) {
        Quiz quiz = admin.getQuiz(quizId);
        Map<Long, QuizItem> items = itemRepository.findByQuizIdOrderByPosition(quizId).stream()
                .collect(java.util.stream.Collectors.toMap(QuizItem::getId, java.util.function.Function.identity()));
        int changed = 0;
        for (EnChapterAssignments.ItemAssignment assignment : assignments) {
            QuizItem item = items.get(assignment.itemId());
            if (item == null) {
                throw new QuizNotFoundException("QuizItem", assignment.itemId());
            }
            if (!java.util.Objects.equals(EnChapterLinks.idOf(item.getEnChapter()), assignment.enChapterId())) {
                item.pointToEnChapter(enChapter(assignment.enChapterId()));
                changed++;
            }
            if (assignment.parts() == null || assignment.parts().isEmpty()) {
                continue;
            }
            Map<Long, QuizItemPart> parts = partRepository.findByItemIdOrderByPosition(item.getId()).stream()
                    .collect(java.util.stream.Collectors.toMap(QuizItemPart::getId, java.util.function.Function.identity()));
            for (EnChapterAssignments.PartAssignment partAssignment : assignment.parts()) {
                QuizItemPart part = parts.get(partAssignment.partId());
                if (part == null) {
                    throw new QuizNotFoundException("QuizItemPart", partAssignment.partId());
                }
                if (!java.util.Objects.equals(EnChapterLinks.idOf(part.getEnChapter()), partAssignment.enChapterId())) {
                    part.pointToEnChapter(enChapter(partAssignment.enChapterId()));
                    changed++;
                }
            }
        }
        if (changed > 0) {
            auditLog.record(AuditEvent.of(AuditAction.QUIZ_UPDATED, quizId, quiz.getTitle())
                    .details("capitol EN la " + ro.mathlms.content.RoCount.of(changed, "întrebare sau cerință",
                            "întrebări sau cerințe")));
        }
    }


    private ro.mathlms.enchapter.EnChapter enChapter(Long enChapterId) {
        return enChapterLinks.chosen(enChapterId);
    }

    /** What a question looked like, to word what an edit changed ("punctaj 3 → 5, răspuns corect"). */
    private record ItemSnapshot(String number, String statement, int points, String solution, List<String> options,
                                int correctOption, List<String> hints, String section, Long chapterId,
                                List<String> parts, Long enChapterId, List<String> mistakes, String numericAnswer,
                                String videoId) {

        String changesTo(ItemSnapshot after) {
            return new AuditText.Changes()
                    .addIfDifferent(statement, after.statement, "enunț")
                    .addIf(points != after.points, "punctaj " + points + " → " + after.points)
                    .addIfDifferent(solution, after.solution, "barem")
                    .addIf(options.size() != after.options.size(), "număr de variante")
                    .addIf(options.size() == after.options.size() && !options.equals(after.options), "texte variante")
                    .addIf(correctOption != after.correctOption, "răspuns corect")
                    .addIfDifferent(hints, after.hints, "indicii")
                    .addIfDifferent(section, after.section, "secțiune")
                    .addIfDifferent(chapterId, after.chapterId, "capitol")
                    .addIfDifferent(parts, after.parts, "cerințe")
                    .addIfDifferent(enChapterId, after.enChapterId, "capitol EN")
                    .addIfDifferent(mistakes, after.mistakes, "explicații greșeli")
                    .addIfDifferent(numericAnswer, after.numericAnswer, "răspuns corect")
                    .addIfDifferent(videoId, after.videoId, "clip video")
                    .joined();
        }
    }

    private ItemSnapshot snapshot(QuizItem item) {
        return snapshot(item, optionRepository.findByItemIdOrderByPosition(item.getId()),
                hintRepository.findByItemIdOrderByPosition(item.getId()),
                partRepository.findByItemIdOrderByPosition(item.getId()));
    }

    private ItemSnapshot snapshot(QuizItem item, List<QuizOption> options, List<QuizItemHint> hints,
                                  List<QuizItemPart> parts) {
        List<QuizOption> ordered = options.stream()
                .sorted(java.util.Comparator.comparingInt(QuizOption::getPosition)).toList();
        int correct = -1;
        for (int i = 0; i < ordered.size(); i++) {
            if (ordered.get(i).isCorrect()) {
                correct = i;
            }
        }
        return new ItemSnapshot(QuestionNumbers.of(item, itemRepository.findByQuizIdOrderByPosition(item.getQuiz().getId())),
                item.getStatement(), item.getPoints(), item.getSolution(),
                ordered.stream().map(QuizOption::getText).toList(), correct,
                hints.stream().map(QuizItemHint::getText).toList(), item.getSection(),
                item.getChapter() == null ? null : item.getChapter().getId(),
                parts.stream().map(p -> p.label() + ") " + p.getPoints() + "p " + p.getStatement() + " | " + p.getSolution()
                        + " | " + (p.getEnChapter() == null ? "" : p.getEnChapter().getCode())
                        + " | " + (p.getFinalAnswer() == null ? "" : p.getFinalAnswer())).toList(),
                item.getEnChapter() == null ? null : item.getEnChapter().getId(),
                ordered.stream().map(o -> String.valueOf(o.getMistake())).toList(), item.getNumericAnswer(),
                item.getVideoId());
    }

    /** The clip of the link the teacher gave, or a 400 that says which links are accepted. */
    private static String videoOf(ItemRequest request) {
        try {
            return VideoLink.idOf(request.videoUrl());
        } catch (IllegalArgumentException e) {
            throw new InvalidQuizException(e.getMessage());
        }
    }

    /** The question an option belongs to: 404 for an option that does not exist. */
    public Long itemIdOfOption(Long optionId) {
        return option(optionId).getItem().getId();
    }

    private QuizOption option(Long optionId) {
        return optionRepository.findById(optionId)
                .orElseThrow(() -> new QuizNotFoundException("QuizOption", optionId));
    }

    /**
     * Says what mistake leads to a wrong option; blank takes it away. Only words for the student who chose it, so it may
     * change on a test already taken, and it reaches papers already handed in.
     */
    @Transactional
    public void explainMistake(Long optionId, String mistake) {
        QuizOption option = option(optionId);
        if (option.isCorrect()) {
            throw new InvalidQuizException("Varianta corectă nu are o greșeală de explicat.");
        }
        QuizItem item = option.getItem();
        String before = option.getMistake();
        option.explainMistake(mistake);
        optionRepository.save(option);
        cacheEvictor.evict(CacheNames.QUIZ_STATS, item.getQuiz().getId());
        if (!java.util.Objects.equals(before, option.getMistake()) && admin.seenByStudents(item.getQuiz())) {
            List<QuizItem> items = itemRepository.findByQuizIdOrderByPosition(item.getQuiz().getId());
            String letter = QuizAttemptService.letterOf(optionRepository.findByItemIdOrderByPosition(item.getId()), option);
            admin.recordQuestion(AuditAction.QUESTION_UPDATED, item, QuestionNumbers.of(item, items),
                    "explicație la varianta " + letter + ")");
        }
    }

    @Transactional
    public void deleteItem(Long itemId) {
        QuizItem item = admin.getItem(itemId);
        Quiz quiz = item.getQuiz();
        admin.requireNotTaken(quiz, "nu mai poți șterge întrebări");
        if (quiz.getStatus() == QuizStatus.PUBLISHED && itemRepository.countByQuizId(quiz.getId()) <= 1) {
            throw new InvalidQuizException("Aceasta e ultima întrebare a unui test publicat: apasă întâi „Depublică”, "
                    + "altfel elevii ar vedea un test gol.");
        }
        if (admin.seenByStudents(quiz)) {
            admin.recordQuestion(AuditAction.QUESTION_DELETED, item,
                    QuestionNumbers.of(item, itemRepository.findByQuizIdOrderByPosition(quiz.getId())),
                    AuditText.snippet(item.getStatement(), 80));
        }
        // Only marked: "Anulează" can bring it back for RESTORE_WINDOW; the nightly purge removes it for good.
        item.softDelete(clock.instant(), scope.currentUserId());
        itemRepository.save(item);
        admin.dropScoreCaches();
    }

    /** How long after deleting a question "Anulează" still works. */
    public static final java.time.Duration RESTORE_WINDOW = java.time.Duration.ofMinutes(10);

    /**
     * "Anulează" after deleting a question: back in its place with its options, hints and picture - within
     * {@link #RESTORE_WINDOW}, and only while the test is still not taken (a student starting it meanwhile froze it).
     * Too late is a 409 with the reason.
     */
    @Transactional
    public void restoreItem(Long itemId) {
        QuizItem item = itemRepository.findDeleted(itemId)
                .orElseThrow(() -> new QuizNotFoundException("QuizItem", itemId));
        Quiz quiz = item.getQuiz();
        if (item.getDeletedAt().plus(RESTORE_WINDOW).isBefore(clock.instant())) {
            throw new QuizInUseException("Întrebarea a fost ștearsă acum mai mult de "
                    + RESTORE_WINDOW.toMinutes() + " minute și nu mai poate fi adusă înapoi.");
        }
        admin.requireNotTaken(quiz, "întrebarea ștearsă nu mai poate fi adusă înapoi");
        item.restore();
        itemRepository.save(item);
        admin.dropScoreCaches();
        if (admin.seenByStudents(quiz)) {
            List<QuizItem> items = itemRepository.findByQuizIdOrderByPosition(quiz.getId());
            admin.recordQuestion(AuditAction.QUESTION_RESTORED, item, QuestionNumbers.of(item, items),
                    AuditText.snippet(item.getStatement(), 80));
        }
    }

    /** The test a deleted question belongs to, for the owner check before "Anulează". */
    public Long quizIdOfDeletedItem(Long itemId) {
        return itemRepository.findDeleted(itemId).map(item -> item.getQuiz().getId())
                .orElseThrow(() -> new QuizNotFoundException("QuizItem", itemId));
    }


    /** On a taken item: same points, same options in the same order with the same right one — only the texts change. */
    private List<QuizOption> correctTextsInPlace(QuizItem item, ItemRequest request) {
        String refusal = "Testul „" + item.getQuiz().getTitle() + "” a fost deja dat de elevi: la această întrebare poți "
                + "corecta doar textele (enunț, variante, rezolvare, indicii) — punctajul, numărul de variante și "
                + "varianta corectă nu se mai pot schimba aici. Răspunsul corect se schimbă din Statistici.";
        if (pointsOf(request) != item.getPoints()) {
            throw new QuizInUseException(refusal);
        }
        if (item.getType() != QuizItemType.SINGLE_CHOICE) {
            return List.of();
        }
        List<QuizOption> existing = optionRepository.findByItemIdOrderByPosition(item.getId());
        List<OptionRequest> requested = request.options() == null ? List.of()
                : request.options().stream().sorted(java.util.Comparator.comparingInt(OptionRequest::position)).toList();
        if (requested.size() != existing.size()) {
            throw new QuizInUseException(refusal);
        }
        for (int i = 0; i < existing.size(); i++) {
            if (existing.get(i).isCorrect() != requested.get(i).correct()) {
                throw new QuizInUseException(refusal);
            }
        }
        for (int i = 0; i < existing.size(); i++) {
            existing.get(i).changeText(requested.get(i).text());
            existing.get(i).explainMistake(requested.get(i).mistake());
            optionRepository.save(existing.get(i));
        }
        return existing;
    }

    /** An item's points: given, or - for a problem with requirements a), b)... - their sum. */
    private static int pointsOf(ItemRequest request) {
        return request.parts() == null || request.parts().isEmpty()
                ? request.points()
                : request.parts().stream().mapToInt(PartDtos.PartRequest::points).sum();
    }

    private static void requireNumber(ItemRequest request) {
        if (request.type() == QuizItemType.NUMERIC && NumericAnswer.parse(request.numericAnswer()).isEmpty()) {
            throw new InvalidQuizException("Scrie răspunsul corect ca număr: 12, 0,5, 1/2 sau 0,(3).");
        }
    }

    private static void requireValidParts(ItemRequest request) {
        List<PartDtos.PartRequest> parts = request.parts();
        if (parts == null || parts.isEmpty()) {
            return;
        }
        if (request.type() != QuizItemType.OPEN) {
            throw new InvalidQuizException("Doar o întrebare cu rezolvare poate avea cerințe a), b).");
        }
        if (parts.size() > QuizItemPart.MAX_PARTS) {
            throw new InvalidQuizException("O întrebare are cel mult " + QuizItemPart.MAX_PARTS + " cerințe.");
        }
        if (parts.stream().anyMatch(p -> p.statement() == null || p.statement().isBlank())) {
            throw new InvalidQuizException("Fiecare cerință are nevoie de un enunț.");
        }
        if (parts.stream().anyMatch(p -> p.finalAnswer() != null && !p.finalAnswer().isBlank()
                && NumericAnswer.parse(p.finalAnswer()).isEmpty())) {
            throw new InvalidQuizException("Rezultatul final al unei cerințe se scrie ca număr: 12, 0,5, 1/2 sau 0,(3). "
                    + "Lasă-l gol dacă rezultatul nu e un număr.");
        }
    }

    /** Persists an open problem's requirements in order (a, b, c...). Null/empty = none. */
    private List<QuizItemPart> saveParts(QuizItem item, List<PartDtos.PartRequest> parts) {
        if (parts == null || parts.isEmpty()) {
            return List.of();
        }
        List<QuizItemPart> saved = new java.util.ArrayList<>();
        for (int i = 0; i < parts.size(); i++) {
            PartDtos.PartRequest part = parts.get(i);
            QuizItemPart fresh = new QuizItemPart(item, i, part.statement(), part.points(), part.solution());
            fresh.pointToEnChapter(enChapter(part.enChapterId()));
            fresh.expectResult(part.finalAnswer());
            saved.add(partRepository.save(fresh));
        }
        return saved;
    }

    /** On a taken problem: the same requirements with the same points - only their texts and barem change. */
    private List<QuizItemPart> correctPartTextsInPlace(QuizItem item, ItemRequest request) {
        List<QuizItemPart> existing = partRepository.findByItemIdOrderByPosition(item.getId());
        List<PartDtos.PartRequest> requested = request.parts() == null ? List.of() : request.parts();
        boolean same = existing.size() == requested.size();
        for (int i = 0; same && i < existing.size(); i++) {
            same = existing.get(i).getPoints() == requested.get(i).points();
        }
        if (!same) {
            throw new QuizInUseException("Testul „" + item.getQuiz().getTitle() + "” a fost deja dat de elevi: la "
                    + "această întrebare poți corecta doar textele cerințelor și baremul — numărul lor și punctajele nu se "
                    + "mai pot schimba.");
        }
        for (int i = 0; i < existing.size(); i++) {
            existing.get(i).update(requested.get(i).statement(), requested.get(i).solution());
            existing.get(i).pointToEnChapter(enChapter(requested.get(i).enChapterId())); // where to revise: allowed
            // The expected result too: no grade comes from it, it only tells the teacher what the typed one is worth.
            existing.get(i).expectResult(requested.get(i).finalAnswer());
            partRepository.save(existing.get(i));
        }
        return existing;
    }

    private static void requireValidHints(List<String> hints) {
        if (hints == null) {
            return;
        }
        if (hints.size() > QuizItem.MAX_HINTS) {
            throw new InvalidQuizException("O întrebare are cel mult " + QuizItem.MAX_HINTS + " indicii.");
        }
        if (hints.stream().anyMatch(h -> h == null || h.isBlank())) {
            throw new InvalidQuizException("Un indiciu nu poate fi gol.");
        }
    }

    /** Persists an item's (already validated) hints in the order given, numbered from 1. Null/empty = no hints. */
    private List<QuizItemHint> saveHints(QuizItem item, List<String> hints) {
        if (hints == null || hints.isEmpty()) {
            return List.of();
        }
        List<QuizItemHint> saved = new java.util.ArrayList<>();
        for (int i = 0; i < hints.size(); i++) {
            saved.add(hintRepository.save(new QuizItemHint(item, i + 1, hints.get(i))));
        }
        return saved;
    }

    /**
     * For a single-choice item, validates and persists its options (at least two, at most one correct: a grilă read
     * from photos may wait for its barem to say which - publishing needs it, see {@link #setPublished}). For an open
     * item, options are ignored and none are stored.
     */
    private List<QuizOption> saveOptionsIfSingleChoice(QuizItem item, ItemRequest request) {
        if (item.getType() != QuizItemType.SINGLE_CHOICE) {
            return List.of();
        }
        List<OptionRequest> options = request.options();
        if (options == null || options.size() < 2) {
            throw new InvalidQuizException("O grilă are nevoie de cel puțin două variante.");
        }
        long correct = options.stream().filter(OptionRequest::correct).count();
        if (correct > 1) {
            throw new InvalidQuizException("O grilă are un singur răspuns corect.");
        }
        // A draft may wait for its barem; students already see a published test, so its grile need the answer now.
        if (correct == 0 && item.getQuiz().getStatus() == QuizStatus.PUBLISHED) {
            throw new InvalidQuizException("Testul e publicat: bifează varianta corectă.");
        }
        return options.stream()
                .map(o -> {
                    QuizOption option = new QuizOption(item, o.position(), o.text(), o.correct());
                    option.explainMistake(o.mistake());
                    return optionRepository.save(option);
                })
                .toList();
    }

    private EnChapterLinks.Resolved linksOf(List<QuizItem> quizItems) {
        return enChapterLinks.resolve(quizItems);
    }
}
