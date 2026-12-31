package ro.mathlms.glossary;

import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import ro.mathlms.glossary.Glossary.TermDto;
import ro.mathlms.glossary.Glossary.TermRequest;

import java.util.List;

/** The dictionary: read by every active account, written by the ADMIN, like the EN chapters. */
@RestController
public class GlossaryController {

    private final Glossary glossary;

    public GlossaryController(Glossary glossary) {
        this.glossary = glossary;
    }

    @GetMapping("/api/glossary")
    public List<TermDto> all() {
        return glossary.all();
    }

    @PostMapping("/api/admin/glossary")
    @PreAuthorize("hasRole('ADMIN')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void add(@Valid @RequestBody TermRequest request) {
        glossary.add(request);
    }

    @PutMapping("/api/admin/glossary/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void change(@PathVariable Long id, @Valid @RequestBody TermRequest request) {
        glossary.change(id, request);
    }

    @DeleteMapping("/api/admin/glossary/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void remove(@PathVariable Long id) {
        glossary.remove(id);
    }
}
