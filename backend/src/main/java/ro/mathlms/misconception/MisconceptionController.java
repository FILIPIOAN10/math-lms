package ro.mathlms.misconception;

import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import ro.mathlms.misconception.MisconceptionDtos.CatchUpDto;
import ro.mathlms.misconception.MisconceptionDtos.CatchUpRequest;
import ro.mathlms.misconception.MisconceptionDtos.ClassMisconceptionsDto;
import ro.mathlms.misconception.MisconceptionDtos.MisconceptionDto;
import ro.mathlms.misconception.MisconceptionDtos.MisconceptionRequest;
import ro.mathlms.misconception.MisconceptionDtos.OptionTagDto;
import ro.mathlms.misconception.MisconceptionDtos.StudentMisconceptionDto;
import ro.mathlms.misconception.MisconceptionDtos.TagExplanationRequest;
import ro.mathlms.misconception.MisconceptionDtos.TagRequest;
import ro.mathlms.misconception.MisconceptionDtos.TaggedDto;
import ro.mathlms.misconception.MisconceptionDtos.UntaggedDto;
import ro.mathlms.parent.ParentService;
import ro.mathlms.quiz.QuizItemService;
import ro.mathlms.teaching.TeacherScope;
import ro.mathlms.user.UserRepository;

import java.util.List;

/**
 * Greșeli tipice (V118): the shared catalogue and its tags (staff), the map of a class and a catch-up homework on one
 * mistake (the class's teacher), and the list of one student's typical mistakes for the student, their parent (another
 * parent's child is the parent API's uniform 403) and their teacher.
 */
@RestController
public class MisconceptionController {

    private final MisconceptionService catalogue;
    private final MisconceptionInsightService insights;
    private final QuizItemService itemService;
    private final ParentService parentService;
    private final UserRepository userRepository;
    private final TeacherScope scope;

    public MisconceptionController(MisconceptionService catalogue, MisconceptionInsightService insights,
                                   QuizItemService itemService, ParentService parentService,
                                   UserRepository userRepository, TeacherScope scope) {
        this.catalogue = catalogue;
        this.insights = insights;
        this.itemService = itemService;
        this.parentService = parentService;
        this.userRepository = userRepository;
        this.scope = scope;
    }

    // --- the catalogue ---

    @GetMapping("/api/admin/misconceptions")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public List<MisconceptionDto> list() {
        return catalogue.list();
    }

    @PostMapping("/api/admin/misconceptions")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public ResponseEntity<MisconceptionDto> create(@Valid @RequestBody MisconceptionRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(catalogue.create(request));
    }

    @PutMapping("/api/admin/misconceptions/{id}")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public MisconceptionDto update(@PathVariable Long id, @Valid @RequestBody MisconceptionRequest request) {
        return catalogue.update(id, request);
    }

    @DeleteMapping("/api/admin/misconceptions/{id}")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        catalogue.delete(id);
        return ResponseEntity.noContent().build();
    }

    /** Explanations already written on wrong options that carry no tag yet, grouped by wording. */
    @GetMapping("/api/admin/misconceptions/untagged")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public List<UntaggedDto> untagged() {
        return catalogue.untagged();
    }

    @PostMapping("/api/admin/misconceptions/{id}/tag-explanation")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public TaggedDto tagExplanation(@PathVariable Long id, @Valid @RequestBody TagExplanationRequest request) {
        return new TaggedDto(catalogue.tagExplanation(id, request.text()));
    }

    /** One wrong option's tag; allowed on a test students already took (it changes no grade). */
    @PutMapping("/api/admin/quiz-options/{optionId}/misconception")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public ResponseEntity<Void> tag(@PathVariable Long optionId, @RequestBody TagRequest request) {
        scope.requireQuizItem(itemService.itemIdOfOption(optionId));
        catalogue.tag(optionId, request.misconceptionId());
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/api/admin/quizzes/{quizId}/misconception-tags")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public List<OptionTagDto> tagsOfQuiz(@PathVariable Long quizId) {
        scope.requireQuiz(quizId);
        return catalogue.tagsOfQuiz(quizId);
    }

    // --- what the tags tell ---

    @GetMapping("/api/admin/classes/{classId}/misconceptions")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public ClassMisconceptionsDto forClass(@PathVariable Long classId) {
        scope.requireClass(classId);
        return insights.forClass(classId);
    }

    @PostMapping("/api/admin/misconceptions/{id}/catch-up")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public ResponseEntity<CatchUpDto> catchUp(@PathVariable Long id, @Valid @RequestBody CatchUpRequest request) {
        scope.requireClass(request.schoolClassId());
        return ResponseEntity.status(HttpStatus.CREATED).body(insights.catchUp(id, request));
    }

    @GetMapping("/api/admin/students/{studentId}/misconceptions")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public List<StudentMisconceptionDto> forTeacher(@PathVariable Long studentId) {
        scope.requireStudent(studentId);
        return insights.forTeacher(studentId);
    }

    @GetMapping("/api/student/misconceptions")
    @PreAuthorize("hasRole('STUDENT')")
    public List<StudentMisconceptionDto> mine(Authentication auth) {
        Long me = userRepository.findByEmail(auth.getName()).orElseThrow().getId();
        return insights.forStudent(me);
    }

    @GetMapping("/api/parent/children/{studentId}/misconceptions")
    @PreAuthorize("hasRole('PARENT')")
    public List<StudentMisconceptionDto> forParent(@PathVariable Long studentId, Authentication auth) {
        return insights.forStudent(parentService.ownChild(auth.getName(), studentId).getId());
    }
}
