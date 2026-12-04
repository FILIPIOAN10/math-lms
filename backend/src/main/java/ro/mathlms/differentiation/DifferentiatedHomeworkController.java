package ro.mathlms.differentiation;

import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import ro.mathlms.differentiation.DifferentiationDtos.CreateRequest;
import ro.mathlms.differentiation.DifferentiationDtos.CreatedDto;
import ro.mathlms.differentiation.DifferentiationDtos.HomeworkDto;
import ro.mathlms.differentiation.DifferentiationDtos.LevelsDto;
import ro.mathlms.differentiation.DifferentiationDtos.PreviewDto;
import ro.mathlms.differentiation.DifferentiationDtos.PreviewRequest;

import java.util.List;

/** 7.2: differentiated homework, only for the teacher's own classes (every miss a 404 through TeacherScope). */
@RestController
public class DifferentiatedHomeworkController {

    private final DifferentiatedHomeworkService service;

    public DifferentiatedHomeworkController(DifferentiatedHomeworkService service) {
        this.service = service;
    }

    @PostMapping("/api/admin/classes/{classId}/differentiated/preview")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public PreviewDto preview(@PathVariable Long classId, @Valid @RequestBody PreviewRequest request) {
        return service.preview(classId, request);
    }

    @PostMapping("/api/admin/classes/{classId}/differentiated")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    @ResponseStatus(HttpStatus.CREATED)
    public CreatedDto create(@PathVariable Long classId, @Valid @RequestBody CreateRequest request) {
        return service.create(classId, request);
    }

    @GetMapping("/api/admin/differentiated")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public List<HomeworkDto> list() {
        return service.list();
    }

    @GetMapping("/api/admin/differentiated/{id}/levels")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public LevelsDto levels(@PathVariable Long id) {
        return service.levels(id);
    }
}
