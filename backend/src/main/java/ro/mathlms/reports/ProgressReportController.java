package ro.mathlms.reports;

import jakarta.validation.Valid;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import ro.mathlms.reports.ProgressReportDtos.CommentRequest;
import ro.mathlms.reports.ProgressReportDtos.ProgressReportDto;
import ro.mathlms.reports.ProgressReportDtos.ReportRowDto;
import ro.mathlms.reports.ProgressReportDtos.SentReportDto;
import ro.mathlms.reports.ProgressReportDtos.ShareRequest;
import ro.mathlms.reports.ProgressReportDtos.SharedDto;
import ro.mathlms.teaching.TeacherScope;

import java.time.LocalDate;
import java.util.List;

/**
 * 7.4: the teacher's reports for the parents' meeting (only for their own class: every miss a 404 through
 * {@link TeacherScope}) and the parent's sent reports (only their own child).
 */
@RestController
public class ProgressReportController {

    private final ProgressReportService service;
    private final TeacherScope scope;

    public ProgressReportController(ProgressReportService service, TeacherScope scope) {
        this.service = service;
        this.scope = scope;
    }

    @GetMapping("/api/admin/classes/{classId}/reports")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public List<ReportRowDto> list(@PathVariable Long classId,
                                   @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                   @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        scope.requireClass(classId);
        return service.list(classId, from, to);
    }

    @GetMapping("/api/admin/reports/preview")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public ProgressReportDto preview(@RequestParam Long studentId, @RequestParam Long classId,
                                     @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                     @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        scope.requireClass(classId);
        return service.preview(studentId, classId, from, to, scope.currentUserId());
    }

    @PutMapping("/api/admin/reports/comment")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public ResponseEntity<Void> comment(@Valid @RequestBody CommentRequest request) {
        scope.requireClass(request.classId());
        service.saveComment(request.studentId(), request.classId(), request.from(), request.to(), request.comment());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/api/admin/classes/{classId}/reports/share")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public SharedDto share(@PathVariable Long classId, @Valid @RequestBody ShareRequest request) {
        scope.requireClass(classId);
        return new SharedDto(service.share(classId, request.from(), request.to(), scope.currentUserId()));
    }

    @GetMapping("/api/parent/children/{childId}/reports")
    @PreAuthorize("hasRole('PARENT')")
    public List<SentReportDto> sent(@PathVariable Long childId, Authentication auth) {
        return service.sentTo(auth.getName(), childId);
    }

    @GetMapping("/api/parent/children/{childId}/reports/{reportId}")
    @PreAuthorize("hasRole('PARENT')")
    public ProgressReportDto sentReport(@PathVariable Long childId, @PathVariable Long reportId, Authentication auth) {
        return service.sentReport(auth.getName(), childId, reportId);
    }

    /** „Am văzut” on a sent report (204, also the second time). */
    @PostMapping("/api/parent/children/{childId}/reports/{reportId}/seen")
    @PreAuthorize("hasRole('PARENT')")
    public ResponseEntity<Void> seen(@PathVariable Long childId, @PathVariable Long reportId, Authentication auth) {
        service.markSeen(auth.getName(), childId, reportId);
        return ResponseEntity.noContent().build();
    }
}
