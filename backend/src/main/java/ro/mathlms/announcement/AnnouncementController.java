package ro.mathlms.announcement;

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
import ro.mathlms.announcement.AnnouncementDtos.AnnouncementDto;
import ro.mathlms.announcement.AnnouncementDtos.AnnouncementRequest;
import ro.mathlms.announcement.AnnouncementDtos.TeacherAnnouncementDto;

import java.util.List;

/**
 * 4.4: class announcements. The teacher writes under /api/admin (their own classes, TeacherScope); students and
 * parents read theirs under /api/student and /api/parent and mark one read.
 */
@RestController
@PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
public class AnnouncementController {

    private final AnnouncementService service;

    public AnnouncementController(AnnouncementService service) {
        this.service = service;
    }

    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    @GetMapping("/api/admin/classes/{classId}/announcements")
    public List<TeacherAnnouncementDto> forClass(@PathVariable Long classId) {
        return service.forClass(classId);
    }

    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    @PostMapping("/api/admin/classes/{classId}/announcements")
    public ResponseEntity<TeacherAnnouncementDto> create(@PathVariable Long classId,
                                                         @Valid @RequestBody AnnouncementRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.create(classId, request));
    }

    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    @PutMapping("/api/admin/announcements/{id}")
    public TeacherAnnouncementDto update(@PathVariable Long id, @Valid @RequestBody AnnouncementRequest request) {
        return service.update(id, request);
    }

    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    @DeleteMapping("/api/admin/announcements/{id}")
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        service.delete(id);
        return ResponseEntity.noContent().build();
    }

    @PreAuthorize("hasRole('STUDENT')")
    @GetMapping("/api/student/announcements")
    public List<AnnouncementDto> student(Authentication auth) {
        return service.forStudent(auth.getName());
    }

    @PreAuthorize("hasRole('STUDENT')")
    @PostMapping("/api/student/announcements/{id}/read")
    public ResponseEntity<Void> studentRead(@PathVariable Long id, Authentication auth) {
        service.markRead(id, auth.getName());
        return ResponseEntity.noContent().build();
    }

    @PreAuthorize("hasRole('PARENT')")
    @GetMapping("/api/parent/announcements")
    public List<AnnouncementDto> parent(Authentication auth) {
        return service.forParent(auth.getName());
    }

    @PreAuthorize("hasRole('PARENT')")
    @PostMapping("/api/parent/announcements/{id}/read")
    public ResponseEntity<Void> parentRead(@PathVariable Long id, Authentication auth) {
        service.markRead(id, auth.getName());
        return ResponseEntity.noContent().build();
    }
}
