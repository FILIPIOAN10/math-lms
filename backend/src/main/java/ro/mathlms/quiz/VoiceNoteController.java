package ro.mathlms.quiz;

import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import ro.mathlms.storage.AudioUpload;
import ro.mathlms.teaching.TeacherScope;

/** The spoken comment on one answer ({@link VoiceNotes}): the teacher's side next to the grade, the student's to listen. */
@RestController
public class VoiceNoteController {

    private static final String TEACHER = "/api/admin/quiz/attempts/{attemptId}/responses/{itemId}/audio";
    private static final String STUDENT = "/api/quiz/attempts/{attemptId}/responses/{itemId}/audio";

    private final VoiceNotes notes;
    private final TeacherScope scope;

    public VoiceNoteController(VoiceNotes notes, TeacherScope scope) {
        this.notes = notes;
        this.scope = scope;
    }

    @PutMapping(path = TEACHER, consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void record(@PathVariable Long attemptId, @PathVariable Long itemId, @RequestParam("file") MultipartFile file) {
        scope.requireAttempt(attemptId);
        notes.record(attemptId, itemId, file);
    }

    @DeleteMapping(TEACHER)
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable Long attemptId, @PathVariable Long itemId) {
        scope.requireAttempt(attemptId);
        notes.delete(attemptId, itemId);
    }

    @GetMapping(TEACHER)
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public ResponseEntity<Resource> teacherListens(@PathVariable Long attemptId, @PathVariable Long itemId) {
        scope.requireAttempt(attemptId);
        return sound(notes.forTeacher(attemptId, itemId));
    }

    @GetMapping(STUDENT)
    @PreAuthorize("hasRole('STUDENT')")
    public ResponseEntity<Resource> studentListens(@PathVariable Long attemptId, @PathVariable Long itemId, Authentication auth) {
        return sound(notes.forStudent(attemptId, itemId, auth.getName()));
    }

    /** Never cached: it is about a minor's work, and the teacher may record it again under the same address. */
    private static ResponseEntity<Resource> sound(Resource file) {
        return ResponseEntity.ok().contentType(AudioUpload.Kind.ofName(String.valueOf(file.getFilename())).type())
                .cacheControl(CacheControl.noStore()).body(file);
    }
}
