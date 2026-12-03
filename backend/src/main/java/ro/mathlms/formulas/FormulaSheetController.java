package ro.mathlms.formulas;

import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import ro.mathlms.formulas.FormulaDtos.AddRequest;
import ro.mathlms.formulas.FormulaDtos.CopyResult;
import ro.mathlms.formulas.FormulaDtos.DrillAnswer;
import ro.mathlms.formulas.FormulaDtos.EntryDto;
import ro.mathlms.formulas.FormulaDtos.FormulaDto;
import ro.mathlms.formulas.FormulaDtos.NoteRequest;
import ro.mathlms.formulas.FormulaDtos.SheetDto;
import ro.mathlms.teaching.TeacherScope;

import java.util.List;

/** Fișa mea de formule (6.5): the student's sheet and „Repetă”; the teacher's recommended sheet per class. */
@RestController
public class FormulaSheetController {

    private final FormulaSheetService service;
    private final TeacherScope scope;

    public FormulaSheetController(FormulaSheetService service, TeacherScope scope) {
        this.service = service;
        this.scope = scope;
    }

    @GetMapping("/api/student/formula-sheet")
    @PreAuthorize("hasRole('STUDENT')")
    public SheetDto sheet(Authentication auth) {
        return service.sheet(auth.getName());
    }

    @PostMapping("/api/student/formula-sheet")
    @PreAuthorize("hasRole('STUDENT')")
    public EntryDto add(@RequestBody AddRequest request, Authentication auth) {
        return service.add(auth.getName(), request);
    }

    @PatchMapping("/api/student/formula-sheet/{id}")
    @PreAuthorize("hasRole('STUDENT')")
    public EntryDto note(@PathVariable Long id, @RequestBody NoteRequest request, Authentication auth) {
        return service.updateNote(auth.getName(), id, request.note());
    }

    @PutMapping("/api/student/formula-sheet/order")
    @PreAuthorize("hasRole('STUDENT')")
    public ResponseEntity<Void> order(@RequestBody List<Long> ids, Authentication auth) {
        service.order(auth.getName(), ids);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/api/student/formula-sheet/{id}")
    @PreAuthorize("hasRole('STUDENT')")
    public ResponseEntity<Void> remove(@PathVariable Long id, Authentication auth) {
        service.remove(auth.getName(), id);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/api/student/formula-sheet/drill")
    @PreAuthorize("hasRole('STUDENT')")
    public List<EntryDto> drill(Authentication auth) {
        return service.drill(auth.getName());
    }

    @PostMapping("/api/student/formula-sheet/drill/{id}")
    @PreAuthorize("hasRole('STUDENT')")
    public EntryDto answer(@PathVariable Long id, @RequestBody DrillAnswer answer, Authentication auth) {
        return service.answer(auth.getName(), id, answer.known());
    }

    @PostMapping("/api/student/formula-sheet/copy-class")
    @PreAuthorize("hasRole('STUDENT')")
    public CopyResult copyClass(Authentication auth) {
        return new CopyResult(service.copyClass(auth.getName()));
    }

    /** Every formula marked in the lessons: the teacher's picker. */
    @GetMapping("/api/admin/en-formulas")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public List<FormulaDto> formulas() {
        return service.formulas();
    }

    @GetMapping("/api/admin/classes/{classId}/formula-sheet")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public List<FormulaDto> classSheet(@PathVariable Long classId) {
        scope.requireClass(classId);
        return service.classSheet(classId);
    }

    @PutMapping("/api/admin/classes/{classId}/formula-sheet")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public List<FormulaDto> saveClassSheet(@PathVariable Long classId, @RequestBody List<Long> formulaIds) {
        scope.requireClass(classId);
        return service.saveClassSheet(classId, formulaIds);
    }
}
