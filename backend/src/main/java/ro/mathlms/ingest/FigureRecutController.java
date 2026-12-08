package ro.mathlms.ingest;

import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import ro.mathlms.quiz.QuestionImageService;
import ro.mathlms.storage.StoredImage;
import ro.mathlms.teaching.TeacherScope;

import java.time.Duration;
import java.util.List;

/** The test editor's "Ajustează decupajul" for a figure that came from an imported page. Teachers of the test only. */
@RestController
public class FigureRecutController {

    private final FigureRecutService service;
    private final QuestionImageService images;
    private final TeacherScope scope;

    public FigureRecutController(FigureRecutService service, QuestionImageService images, TeacherScope scope) {
        this.service = service;
        this.images = images;
        this.scope = scope;
    }

    /** The part of the page kept around the figure; 404 when the picture was not cut from an imported page. */
    @GetMapping("/api/admin/quiz-items/{itemId}/figure-source")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public ResponseEntity<Resource> source(@PathVariable Long itemId) {
        scope.requireQuizItem(itemId);
        Resource file = images.loadFigureSource(itemId);
        return StoredImage.ok(file)
                .cacheControl(CacheControl.maxAge(Duration.ofHours(1)).cachePrivate())
                .body(file);
    }

    public record RecutRequest(List<Integer> box) {
    }

    @PutMapping("/api/admin/quiz-items/{itemId}/figure")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public ResponseEntity<Void> recut(@PathVariable Long itemId, @RequestBody RecutRequest request) {
        scope.requireQuizItem(itemId);
        service.recut(itemId, request.box());
        return ResponseEntity.noContent().build();
    }
}
