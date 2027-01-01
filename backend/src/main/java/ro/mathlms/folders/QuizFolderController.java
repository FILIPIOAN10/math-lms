package ro.mathlms.folders;

import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import ro.mathlms.folders.QuizFolders.FolderDto;
import ro.mathlms.folders.QuizFolders.FolderRequest;
import ro.mathlms.folders.QuizFolders.FoldersDto;
import ro.mathlms.folders.QuizFolders.PlaceRequest;
import ro.mathlms.teaching.TeacherScope;

import java.util.List;
import java.util.function.Function;

/** The signed-in teacher's own folders of tests; another teacher's folder is one that does not exist. */
@RestController
@RequestMapping("/api/admin/quiz-folders")
@PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
public class QuizFolderController {

    private final QuizFolders folders;
    private final TeacherScope scope;

    public QuizFolderController(QuizFolders folders, TeacherScope scope) {
        this.folders = folders;
        this.scope = scope;
    }

    @GetMapping
    public FoldersDto all() {
        return folders.of(scope.currentUserId());
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public FolderDto add(@Valid @RequestBody FolderRequest request) {
        return folders.add(scope.currentUserId(), request);
    }

    @PutMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void change(@PathVariable Long id, @Valid @RequestBody FolderRequest request) {
        folders.change(scope.currentUserId(), id, request);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void remove(@PathVariable Long id) {
        folders.remove(scope.currentUserId(), id);
    }

    /** Any test of their list, one they may only read too: the folder is theirs, the test does not change. */
    @PutMapping("/tests")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void place(@Valid @RequestBody PlaceRequest request) {
        List<Long> ids = request.quizIds();
        if (scope.keepOwnedQuizzes(ids, Function.identity()).size() < ids.size()) {
            throw FolderException.noTest();
        }
        folders.place(scope.currentUserId(), request);
    }
}
