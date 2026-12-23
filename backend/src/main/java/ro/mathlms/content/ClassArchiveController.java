package ro.mathlms.content;

import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import ro.mathlms.teaching.TeacherScope;

import java.util.List;

/** The archive of classes and the start of a school year, for the class's owner, a FULL co-teacher or an ADMIN. */
@RestController
@PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
public class ClassArchiveController {

    private final ClassArchiveService service;
    private final TeacherScope scope;

    public ClassArchiveController(ClassArchiveService service, TeacherScope scope) {
        this.service = service;
        this.scope = scope;
    }

    /** The archived classes, the last one put away first (a TEACHER gets their own). */
    @GetMapping("/api/admin/classes/archived")
    public List<SchoolClassDto> archived() {
        return scope.keepOwnedClasses(service.archived(), SchoolClass::getId).stream().map(SchoolClassDto::from).toList();
    }

    @PostMapping("/api/admin/classes/{id}/archive")
    public SchoolClassDto archive(@PathVariable Long id) {
        scope.requireFullClass(id);
        return SchoolClassDto.from(service.archive(id));
    }

    @PostMapping("/api/admin/classes/{id}/restore")
    public SchoolClassDto restore(@PathVariable Long id) {
        scope.requireFullClass(id);
        return SchoolClassDto.from(service.restore(id));
    }

    /** Answers the classes of the new year. */
    @PostMapping("/api/admin/classes/school-year")
    public ResponseEntity<List<SchoolClassDto>> startSchoolYear(@Valid @RequestBody SchoolYearRequest request) {
        request.classes().forEach(move -> scope.requireFullClass(move.classId()));
        List<SchoolClass> opened = service.startSchoolYear(request.classes().stream()
                .map(move -> new ClassArchiveService.ClassMove(move.classId(), move.nextName())).toList());
        return ResponseEntity.status(HttpStatus.CREATED).body(opened.stream().map(SchoolClassDto::from).toList());
    }
}
