package ro.mathlms.misconception;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import ro.mathlms.enchapter.EnChapter;
import ro.mathlms.enchapter.EnChapterRepository;
import ro.mathlms.misconception.MisconceptionDtos.MisconceptionDto;
import ro.mathlms.misconception.MisconceptionDtos.MisconceptionRequest;
import ro.mathlms.misconception.MisconceptionDtos.OptionTagDto;
import ro.mathlms.misconception.MisconceptionDtos.UntaggedDto;
import ro.mathlms.quiz.QuizOption;
import ro.mathlms.quiz.QuizOptionRepository;
import ro.mathlms.teaching.TeacherScope;

import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/**
 * The catalogue of typical mistakes (V118), shared by every teacher: anyone adds an entry, only who added it (or an
 * admin) changes or deletes it. Tags go on wrong options of the teacher's own tests, one at a time from the test's
 * statistics, or many at once by grouping the explanations already written on them (V47). Nothing here calls a model.
 */
@Service
@Transactional(readOnly = true)
public class MisconceptionService {

    /** The most explanation groups the catalogue page lists at once, the most-used first. */
    static final int MAX_UNTAGGED = 60;
    private static final int EXAMPLE_LENGTH = 160;

    private final MisconceptionRepository repository;
    private final QuizOptionRepository optionRepository;
    private final EnChapterRepository enChapterRepository;
    private final TeacherScope scope;

    public MisconceptionService(MisconceptionRepository repository, QuizOptionRepository optionRepository,
                                EnChapterRepository enChapterRepository, TeacherScope scope) {
        this.repository = repository;
        this.optionRepository = optionRepository;
        this.enChapterRepository = enChapterRepository;
        this.scope = scope;
    }

    public List<MisconceptionDto> list() {
        Map<Long, Long> counts = new HashMap<>();
        for (Object[] row : repository.countOptions()) {
            counts.put((Long) row[0], (Long) row[1]);
        }
        Long me = scope.restricted() ? scope.currentUserId() : null;
        return repository.findAllWithChapter().stream()
                .map(m -> dto(m, counts.getOrDefault(m.getId(), 0L), me))
                .toList();
    }

    @Transactional
    public MisconceptionDto create(MisconceptionRequest request) {
        String name = cleanName(request.name());
        requireFreeName(name, null);
        Misconception saved = repository.save(new Misconception(name, request.explanation(),
                chapter(request.enChapterId()), scope.currentUserId()));
        return dto(saved, 0, null);
    }

    @Transactional
    public MisconceptionDto update(Long id, MisconceptionRequest request) {
        Misconception misconception = editable(id);
        String name = cleanName(request.name());
        requireFreeName(name, id);
        misconception.describe(name, request.explanation(), chapter(request.enChapterId()));
        long options = repository.countOptions().stream()
                .filter(row -> id.equals(row[0])).mapToLong(row -> (Long) row[1]).sum();
        return dto(misconception, options, null);
    }

    /** Deletes the entry; its options lose the tag (the database's ON DELETE SET NULL), their explanations stay. */
    @Transactional
    public void delete(Long id) {
        repository.delete(editable(id));
    }

    /** Tags one wrong option, or untags it ({@code null}); the caller checked the test is the teacher's to change. */
    @Transactional
    public void tag(Long optionId, Long misconceptionId) {
        QuizOption option = optionRepository.findById(optionId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Varianta nu mai există."));
        if (misconceptionId != null) {
            if (option.isCorrect()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                        "Răspunsul corect nu ascunde o greșeală: etichetează doar variantele greșite.");
            }
            find(misconceptionId);
        }
        option.tagMisconception(misconceptionId);
    }

    /** The tagged options of one test; the caller checked the teacher may read it. */
    public List<OptionTagDto> tagsOfQuiz(Long quizId) {
        return repository.findTagsOfQuiz(quizId);
    }

    /**
     * The explanations written on untagged wrong options of the teacher's tests (every test for an admin), one row
     * per wording - case and spacing aside - the most-used first.
     */
    public List<UntaggedDto> untagged() {
        Map<String, List<QuizOption>> groups = untaggedGroups();
        return groups.values().stream()
                .sorted(Comparator.comparingInt((List<QuizOption> g) -> g.size()).reversed()
                        .thenComparing(g -> key(g.get(0).getMistake())))
                .limit(MAX_UNTAGGED)
                .map(g -> new UntaggedDto(g.get(0).getMistake(), g.size(), example(g.get(0).getItem().getStatement())))
                .toList();
    }

    /** Tags, with entry {@code id}, every untagged wrong option of the teacher's tests whose explanation reads {@code text}. */
    @Transactional
    public int tagExplanation(Long id, String text) {
        find(id);
        List<QuizOption> group = untaggedGroups().getOrDefault(key(text), List.of());
        group.forEach(option -> option.tagMisconception(id));
        return group.size();
    }

    private Map<String, List<QuizOption>> untaggedGroups() {
        Set<Long> visible = scope.restricted() ? scope.myQuizIds() : null;
        Map<String, List<QuizOption>> groups = new LinkedHashMap<>();
        for (QuizOption option : repository.findUntaggedExplained()) {
            if (visible == null || visible.contains(option.getItem().getQuiz().getId())) {
                groups.computeIfAbsent(key(option.getMistake()), k -> new java.util.ArrayList<>()).add(option);
            }
        }
        return groups;
    }

    Misconception find(Long id) {
        return repository.findById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                "Greșeala tipică nu mai e în catalog."));
    }

    /** The entry, if the signed-in teacher added it (an admin may change any). */
    private Misconception editable(Long id) {
        Misconception misconception = find(id);
        if (scope.restricted() && !Objects.equals(misconception.getCreatedBy(), scope.currentUserId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                    "Doar profesorul care a adăugat-o (sau un administrator) o poate schimba.");
        }
        return misconception;
    }

    private void requireFreeName(String name, Long except) {
        boolean taken = repository.findByNameIgnoreCase(name).stream().anyMatch(m -> !m.getId().equals(except));
        if (taken) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "„" + name + "” e deja în catalog.");
        }
    }

    private EnChapter chapter(Long enChapterId) {
        return enChapterId == null ? null : enChapterRepository.findById(enChapterId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Capitolul ales nu există."));
    }

    private static String cleanName(String name) {
        try {
            return Misconception.cleanName(name);
        } catch (IllegalArgumentException e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Numele are între 1 și " + Misconception.MAX_NAME + " de caractere.");
        }
    }

    private static MisconceptionDto dto(Misconception m, long options, Long restrictedTo) {
        boolean editable = restrictedTo == null || Objects.equals(m.getCreatedBy(), restrictedTo);
        return new MisconceptionDto(m.getId(), m.getName(), m.getExplanation(),
                MisconceptionDtos.ChapterRef.of(m.getEnChapter()), options, editable);
    }

    /** One wording of an explanation: case, outer and repeated spaces aside. */
    static String key(String text) {
        return text == null ? "" : text.strip().replaceAll("\\s+", " ").toLowerCase(Locale.ROOT);
    }

    private static String example(String statement) {
        String flat = statement == null ? "" : statement.strip().replaceAll("\\s+", " ");
        return flat.length() <= EXAMPLE_LENGTH ? flat : flat.substring(0, EXAMPLE_LENGTH - 1) + "…";
    }
}
