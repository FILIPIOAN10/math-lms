package ro.mathlms.school;

import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import ro.mathlms.school.SchoolDtos.AddClassTeacherRequest;
import ro.mathlms.school.SchoolDtos.ClassTeacherDto;
import ro.mathlms.school.SchoolDtos.CreateSchoolRequest;
import ro.mathlms.school.SchoolDtos.MemberDto;
import ro.mathlms.school.SchoolDtos.MemberRequest;
import ro.mathlms.school.SchoolDtos.PrincipalClassDetailDto;
import ro.mathlms.school.SchoolDtos.PrincipalClassDto;
import ro.mathlms.school.SchoolDtos.SchoolDto;
import ro.mathlms.school.SchoolDtos.SchoolQuizDto;
import ro.mathlms.school.SchoolDtos.SharingRequest;
import ro.mathlms.teaching.TeacherScope;

import java.util.List;

/**
 * 7.5 endpoints: the platform admin's schools ({@code /api/admin/schools}, ADMIN only), a class's co-teachers (read by
 * any teacher of the class, changed only with a FULL right), sharing a test with the school (its author only) and the
 * colleagues' shared tests, and the principal's read-only board ({@code /api/principal}).
 */
@RestController
public class SchoolController {

    private final SchoolService service;
    private final PrincipalService principal;
    private final TeacherScope scope;

    public SchoolController(SchoolService service, PrincipalService principal, TeacherScope scope) {
        this.service = service;
        this.principal = principal;
        this.scope = scope;
    }

    // --- the platform admin ---

    @GetMapping("/api/admin/schools")
    @PreAuthorize("hasRole('ADMIN')")
    public List<SchoolDto> schools() {
        return service.schools();
    }

    @PostMapping("/api/admin/schools")
    @PreAuthorize("hasRole('ADMIN')")
    @ResponseStatus(HttpStatus.CREATED)
    public SchoolDto create(@Valid @RequestBody CreateSchoolRequest request) {
        return service.create(request.name(), request.city());
    }

    @GetMapping("/api/admin/schools/{id}/members")
    @PreAuthorize("hasRole('ADMIN')")
    public List<MemberDto> members(@PathVariable Long id) {
        return service.members(id);
    }

    @PutMapping("/api/admin/schools/{id}/members")
    @PreAuthorize("hasRole('ADMIN')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void setMember(@PathVariable Long id, @Valid @RequestBody MemberRequest request) {
        service.setMember(id, request.email(), request.role());
    }

    @DeleteMapping("/api/admin/schools/{id}/members/{userId}")
    @PreAuthorize("hasRole('ADMIN')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void removeMember(@PathVariable Long id, @PathVariable Long userId) {
        service.removeMember(id, userId);
    }

    // --- a class's teachers ---

    @GetMapping("/api/admin/classes/{id}/teachers")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public List<ClassTeacherDto> classTeachers(@PathVariable Long id) {
        scope.requireClass(id);
        return service.classTeachers(id);
    }

    @PostMapping("/api/admin/classes/{id}/teachers")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    @ResponseStatus(HttpStatus.CREATED)
    public ClassTeacherDto addClassTeacher(@PathVariable Long id, @Valid @RequestBody AddClassTeacherRequest request) {
        scope.requireFullClass(id);
        return service.addClassTeacher(id, request.email(), request.permission());
    }

    @DeleteMapping("/api/admin/classes/{id}/teachers/{teacherId}")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void removeClassTeacher(@PathVariable Long id, @PathVariable Long teacherId) {
        scope.requireFullClass(id);
        service.removeClassTeacher(id, teacherId);
    }

    // --- tests shared with the school ---

    @PutMapping("/api/admin/quizzes/{id}/sharing")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void setSharing(@PathVariable Long id, @RequestBody SharingRequest request) {
        scope.requireQuizAuthor(id);
        service.setSharing(id, request.shared());
    }

    /** The colleagues' tests shared with the caller's school. */
    @GetMapping("/api/admin/quizzes/school")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public List<SchoolQuizDto> schoolQuizzes() {
        return service.schoolQuizzes();
    }

    /** Which of the caller's visible tests are shared with the school (for the „Partajează” menu). */
    @GetMapping("/api/admin/quizzes/shared-ids")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public List<Long> sharedIds() {
        return scope.restricted() ? service.sharedQuizIds(scope.myQuizIds()) : service.allSharedQuizIds();
    }

    // --- the principal ---

    @GetMapping("/api/principal/classes")
    @PreAuthorize("hasRole('PRINCIPAL')")
    public List<PrincipalClassDto> principalClasses(Authentication auth) {
        return principal.classes(auth.getName());
    }

    @GetMapping("/api/principal/classes/{id}")
    @PreAuthorize("hasRole('PRINCIPAL')")
    public PrincipalClassDetailDto principalClass(@PathVariable Long id, Authentication auth) {
        return principal.classDetail(auth.getName(), id);
    }
}
