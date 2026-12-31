package ro.mathlms.demo;

import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import ro.mathlms.content.SchoolClassDto;

/** „Încearcă cu o clasă de probă" and „Șterge clasa de probă": always the signed-in teacher's own. */
@RestController
@RequestMapping("/api/admin/demo-class")
@PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
public class DemoClassController {

    private final DemoClassService service;

    public DemoClassController(DemoClassService service) {
        this.service = service;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public SchoolClassDto create(Authentication auth) {
        return SchoolClassDto.from(service.create(auth.getName()));
    }

    @DeleteMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(Authentication auth) {
        service.delete(auth.getName());
    }
}
