package ro.mathlms.quiz;

import ro.mathlms.content.Chapter;
import ro.mathlms.enchapter.EnChapterLinkDto;
import ro.mathlms.enchapter.LessonLinks;
import ro.mathlms.quiz.StudentQuizDtos.AnswerFeedbackDto;
import ro.mathlms.quiz.StudentQuizDtos.AttemptResultViewDto;
import ro.mathlms.quiz.StudentQuizDtos.ChapterLinkDto;
import ro.mathlms.quiz.StudentQuizDtos.ItemResultDto;
import ro.mathlms.quiz.StudentQuizDtos.PartLessonDto;
import ro.mathlms.quiz.StudentQuizDtos.RevealedHintsDto;
import ro.mathlms.quiz.StudentQuizDtos.StudentItemDto;
import ro.mathlms.quiz.StudentQuizDtos.StudentQuizDto;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * What a student is shown of a test and of their attempt at it ({@link QuizAttemptService}): the questions with the
 * answers hidden, the feedback on a practice answer, the hints already revealed, and the result once handed in. It only
 * reads: plain code inside the service's transactions, built by the service from its own repositories.
 */
final class StudentQuizViews {

    private final QuizItemRepository itemRepository;
    private final QuizOptionRepository optionRepository;
    private final QuizItemHintRepository hintRepository;
    private final QuizItemPartRepository partRepository;
    private final ItemResponseRepository responseRepository;
    private final QuizAttemptRepository attemptRepository;
    private final EnChapterLinks enChapterLinks;
    private final AnswerKeys answerKeys;
    // „De ce am greșit?" (V70): from the service once Spring has them; none in the unit tests built with `new`.
    private ExplanationRequests explanationRequests;
    private LessonLinks lessonLinks;
    private ItemFlags itemFlags;

    StudentQuizViews(QuizRepository quizRepository, QuizItemRepository itemRepository,
                     QuizOptionRepository optionRepository, QuizItemHintRepository hintRepository,
                     QuizItemPartRepository partRepository, ItemResponseRepository responseRepository,
                     QuizAttemptRepository attemptRepository, EnChapterLinks enChapterLinks) {
        this.itemRepository = itemRepository;
        this.optionRepository = optionRepository;
        this.hintRepository = hintRepository;
        this.partRepository = partRepository;
        this.responseRepository = responseRepository;
        this.attemptRepository = attemptRepository;
        this.enChapterLinks = enChapterLinks;
        this.answerKeys = new AnswerKeys(quizRepository);
    }

    void useExplanations(ExplanationRequests explanationRequests, LessonLinks lessonLinks) {
        this.explanationRequests = explanationRequests;
        this.lessonLinks = lessonLinks;
    }

    void useFlags(ItemFlags itemFlags) {
        this.itemFlags = itemFlags;
    }

    /** The quiz as the student sees it; hint counts only exist in a practice - a graded test hides even that. */
    StudentQuizDto studentQuiz(Quiz quiz, QuizAttempt attempt) {
        AttemptMode mode = attempt.getMode();
        Map<Long, Integer> hintCounts = mode == AttemptMode.PRACTICE ? hintCounts(quiz.getId()) : Map.of();
        List<QuizItem> quizItems = itemRepository.findByQuizIdOrderByPosition(quiz.getId());
        Map<Long, List<QuizItemPart>> parts = partsOf(quizItems);
        Map<Long, List<QuizOption>> options = optionsOf(quizItems); // one query for the whole quiz, not one per question
        // In this attempt's own order when the test is shuffled (answers are matched by id, so nothing else changes).
        List<StudentItemDto> items = AttemptOrder.items(attempt, quizItems).stream()
                .map(item -> StudentItemDto.from(item,
                        AttemptOrder.options(attempt, item.getId(), options.getOrDefault(item.getId(), List.of())),
                        hintCounts.getOrDefault(item.getId(), 0), parts.getOrDefault(item.getId(), List.of())))
                .toList();
        // A practice has no clock, so no extra time to show; a test shows the minutes this student really has.
        return StudentQuizDto.of(quiz, items, mode == AttemptMode.PRACTICE ? 0 : attempt.getStudent().getExtraTimePercent());
    }

    /** The hints a practice has already revealed, per item, so a reloaded page shows them again. */
    List<RevealedHintsDto> revealedHints(List<ItemResponse> responses) {
        return responses.stream()
                .filter(response -> response.getHintsUsed() > 0)
                .map(response -> new RevealedHintsDto(response.getItem().getId(),
                        hintRepository.findByItemIdOrderByPosition(response.getItem().getId()).stream()
                                .limit(response.getHintsUsed())
                                .map(QuizItemHint::getText)
                                .toList()))
                .toList();
    }

    /** The EN links of a quiz: numbering a question takes all of them. */
    EnChapterLinks.Resolved linksOf(Quiz quiz) {
        return enChapterLinks.resolve(itemRepository.findByQuizIdOrderByPosition(quiz.getId()));
    }

    /** What a PRACTICE answer reveals: the verdict (SINGLE_CHOICE), the right option's id, the barem, the lesson if wrong. */
    AnswerFeedbackDto feedbackFor(QuizItem item, ItemResponse response, EnChapterLinks.Resolved links) {
        EnChapterLinkDto lesson = Boolean.FALSE.equals(response.getCorrect()) ? links.linkOf(item) : null;
        if (item.getType() == QuizItemType.NUMERIC) {
            return new AnswerFeedbackDto(response.getCorrect(), null, item.getSolution(), null, item.getNumericAnswer(),
                    lesson, List.of(), item.getVideoId());
        }
        if (item.getType() != QuizItemType.SINGLE_CHOICE) {
            // No verdict on an open problem: the student compares with the barem, so the lessons come with it.
            List<QuizItemPart> parts = partRepository.findByItemIdOrderByPosition(item.getId());
            return new AnswerFeedbackDto(null, null, item.getSolution(), null, null,
                    parts.isEmpty() ? links.linkOf(item) : null,
                    parts.stream().map(p -> new PartLessonDto(p.label(), links.linkOf(p))).toList(), item.getVideoId());
        }
        Long correctOptionId = optionRepository.findByItemIdOrderByPosition(item.getId()).stream()
                .filter(QuizOption::isCorrect)
                .map(QuizOption::getId)
                .findFirst().orElse(null);
        return new AnswerFeedbackDto(response.getCorrect(), correctOptionId, item.getSolution(), response.mistakeExplained(),
                null, lesson, List.of(), item.getVideoId());
    }

    /** The student's own handed-in attempt, question by question ({@link QuizAttemptService#getResult}). */
    AttemptResultViewDto result(Long attemptId, String studentEmail) {
        QuizAttempt attempt = attemptRepository.findById(attemptId)
                .filter(a -> a.getStudent().getEmail().equals(studentEmail))
                .orElseThrow(() -> new QuizNotFoundException("QuizAttempt", attemptId));
        if (attempt.getStatus() == QuizAttemptStatus.IN_PROGRESS) {
            throw new InvalidQuizException("Predă testul ca să vezi rezultatul.");
        }
        List<QuizAttempt> atQuiz = attempt.getMode() == AttemptMode.PRACTICE ? List.of()
                : attemptRepository.findByStudentIdAndQuizIdIn(attempt.getStudent().getId(), List.of(attempt.getQuiz().getId()));
        boolean resultAwaited = answerKeys.resultAwaited(attempt.getQuiz(), atQuiz);
        Set<Long> toCorrect = answerKeys.openItems(attempt.getQuiz(), atQuiz);

        List<QuizItem> items = itemRepository.findByQuizIdOrderByPosition(attempt.getQuiz().getId());
        List<QuizItem> resultItems = AttemptOrder.items(attempt, items);
        Map<Long, ItemResponse> byItem = responseRepository.findByAttemptId(attemptId).stream()
                .collect(Collectors.toMap(r -> r.getItem().getId(), Function.identity()));

        Map<Long, Integer> hintCounts = attempt.getMode() == AttemptMode.PRACTICE
                ? hintCounts(attempt.getQuiz().getId()) : Map.of();
        Map<Long, List<QuizItemPart>> partsByItem = partsOf(items);
        Map<Long, List<QuizOption>> optionsByItem = optionsOf(items);
        EnChapterLinks.Resolved links = enChapterLinks.resolve(items);
        Set<Long> withExercises = chaptersWithExercises(attempt.getQuiz(), items);
        Set<Long> asked = explanationRequests == null ? Set.of() : explanationRequests.askedBy(attempt.getStudent().getId(),
                byItem.values().stream().map(ItemResponse::getSelectedOption).filter(Objects::nonNull)
                        .filter(o -> !o.isCorrect()).map(QuizOption::getId).toList());
        Set<Long> flagged = itemFlags == null ? Set.of()
                : itemFlags.flaggedBy(attempt.getStudent().getId(), attempt.getQuiz().getId());
        int maxScore = 0;
        List<ItemResultDto> itemResults = new ArrayList<>();
        for (QuizItem item : resultItems) {
            maxScore += item.getPoints();
            ItemResponse response = byItem.get(item.getId());
            boolean keyHidden = resultAwaited || toCorrect.contains(item.getId());
            String selectedText = null;
            String correctText = null;
            String selectedLetter = null;
            String correctLetter = null;
            boolean photoUploaded = false;
            if (item.getType() == QuizItemType.SINGLE_CHOICE) {
                List<QuizOption> options = AttemptOrder.options(attempt, item.getId(),
                        optionsByItem.getOrDefault(item.getId(), List.of()));
                QuizOption correctOption = options.stream().filter(QuizOption::isCorrect).findFirst().orElse(null);
                if (correctOption != null) {
                    correctText = correctOption.getText();
                    correctLetter = QuizAttemptService.letterOf(options, correctOption);
                }
                if (response != null && response.getSelectedOption() != null) {
                    selectedText = response.getSelectedOption().getText();
                    selectedLetter = QuizAttemptService.letterOf(options, response.getSelectedOption());
                }
            } else if (item.getType() == QuizItemType.NUMERIC) {
                correctText = item.getNumericAnswer();
                selectedText = response == null ? null : response.getNumericAnswer();
            } else {
                photoUploaded = response != null && response.hasPhotos();
            }
            if (keyHidden) { // right or wrong only: the student still waits for the result, or may correct it
                correctText = null;
                correctLetter = null;
            }
            List<PartDtos.GradedPartDto> parts =
                    PartDtos.GradedPartDto.forStudent(partsByItem.getOrDefault(item.getId(), List.of()), response, links);
            itemResults.add(new ItemResultDto(
                    item.getId(), item.getPosition(), item.getType(), item.getStatement(), item.getPoints(),
                    response == null ? null : response.pointsForStudent(),
                    response == null ? null : response.getCorrect(),
                    selectedText, correctText, keyHidden ? null : item.getSolution(), photoUploaded,
                    response == null ? 0 : response.getHintsUsed(),
                    hintCounts.getOrDefault(item.getId(), 0),
                    response == null ? null : response.getTeacherComment(),
                    item.getSection(),
                    item.getImageKey(),
                    response == null ? List.of() : response.photoIds(),
                    response == null ? Map.of() : response.photoInkForStudent(),
                    keyHidden ? parts.stream().map(PartDtos.GradedPartDto::withoutBarem).toList() : parts,
                    selectedLetter, correctLetter, links.linkOf(item),
                    keyHidden || response == null ? null : response.mistakeExplained(),
                    chapterLink(chapterOf(attempt.getQuiz(), item), withExercises),
                    keyHidden ? null : mistakeLesson(response),
                    response != null && response.getSelectedOption() != null
                            && asked.contains(response.getSelectedOption().getId()),
                    keyHidden ? null : item.getVideoId(),
                    response != null && response.teacherAudioForStudent() != null,
                    flagged.contains(item.getId()),
                    response == null ? null : response.getCorrectedPoints(),
                    !resultAwaited && toCorrect.contains(item.getId())));
        }
        return new AttemptResultViewDto(attempt.getId(), attempt.getQuiz().getTitle(),
                attempt.getStatus(), attempt.getScore(), maxScore, itemResults, attempt.getMode(),
                attempt.getTeacherComment(), attempt.getQuiz().getId(),
                attempt.getQuiz().isPracticeAllowed() && attempt.getQuiz().getStatus() == QuizStatus.PUBLISHED,
                resultAwaited, null, ItemResponse.correctedScore(attempt.getScore(), byItem.values()),
                toCorrect.isEmpty() ? 0 : answerKeys.correctable(attempt, atQuiz).size());
    }

    /** The lesson under the teacher's explanation of the wrong option chosen; null = none. */
    LessonLinks.LessonLinkDto mistakeLesson(ItemResponse response) {
        if (lessonLinks == null || response == null || response.mistakeExplained() == null) {
            return null;
        }
        QuizOption chosen = response.getSelectedOption();
        return lessonLinks.ofId(chosen.getMistakeLessonId(), chosen.getMistakeLessonPage()).orElse(null);
    }

    /** A question's own chapter, or the quiz's. */
    private static Chapter chapterOf(Quiz quiz, QuizItem item) {
        return item.getChapter() != null ? item.getChapter() : quiz.getChapter();
    }

    private Set<Long> chaptersWithExercises(Quiz quiz, List<QuizItem> items) {
        Set<Long> chapters = items.stream().map(item -> chapterOf(quiz, item)).filter(Objects::nonNull)
                .map(Chapter::getId).collect(Collectors.toSet());
        return chapters.isEmpty() ? Set.of() : itemRepository.findChaptersWithExercises(chapters);
    }

    /** Only a chapter with exercises in it is worth a link. */
    private static ChapterLinkDto chapterLink(Chapter chapter, Set<Long> withExercises) {
        if (chapter == null || !withExercises.contains(chapter.getId())) {
            return null;
        }
        return new ChapterLinkDto(chapter.getId(), chapter.getTitle(), chapter.getBook().getId(),
                chapter.getBook().getSchoolClass().getId());
    }

    private Map<Long, Integer> hintCounts(Long quizId) {
        return hintRepository.countsByQuizId(quizId).stream()
                .collect(Collectors.toMap(HintCount::itemId, count -> count.total().intValue()));
    }

    /** The options of each item of a quiz, by item id, in one query. */
    Map<Long, List<QuizOption>> optionsOf(List<QuizItem> items) {
        if (items.isEmpty()) {
            return Map.of();
        }
        return optionRepository.findByItemIdInOrderByItemIdAscPositionAsc(items.stream().map(QuizItem::getId).toList())
                .stream().collect(Collectors.groupingBy(o -> o.getItem().getId()));
    }

    /** The requirements a), b)... of each item of a quiz, by item id (most items have none). */
    Map<Long, List<QuizItemPart>> partsOf(List<QuizItem> items) {
        if (items.isEmpty()) {
            return Map.of();
        }
        return partRepository.findByItemIdInOrderByItemIdAscPositionAsc(items.stream().map(QuizItem::getId).toList())
                .stream().collect(Collectors.groupingBy(p -> p.getItem().getId()));
    }
}
