package ro.mathlms.simulation;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import ro.mathlms.parent.ParentService;
import ro.mathlms.simulation.SimulationDtos.SelfGradeRequest;
import ro.mathlms.simulation.SimulationDtos.SelfGradeSheetDto;
import ro.mathlms.simulation.SimulationDtos.SimulationHistoryDto;
import ro.mathlms.simulation.SimulationDtos.SimulationReportDto;
import ro.mathlms.simulation.SimulationDtos.SimulationSettingsDto;
import ro.mathlms.simulation.SimulationDtos.SimulationSummaryDto;
import ro.mathlms.simulation.SimulationDtos.StartedSimulationDto;
import ro.mathlms.teaching.TeacherScope;

import java.util.List;
import java.util.Map;

/** Simulare EN (6.3): the student's own, the time per question, the parent's and the teacher's lists, class settings. */
@RestController
public class EnSimulationController {

    private final EnSimulationService service;
    private final ParentService parentService;
    private final TeacherScope scope;

    public EnSimulationController(EnSimulationService service, ParentService parentService, TeacherScope scope) {
        this.service = service;
        this.parentService = parentService;
        this.scope = scope;
    }

    @PostMapping("/api/student/simulations")
    @PreAuthorize("hasRole('STUDENT')")
    public StartedSimulationDto start(Authentication auth) {
        return service.start(auth.getName());
    }

    @GetMapping("/api/student/simulations")
    @PreAuthorize("hasRole('STUDENT')")
    public SimulationHistoryDto history(Authentication auth) {
        return service.history(auth.getName());
    }

    @GetMapping("/api/student/simulations/{attemptId}/report")
    @PreAuthorize("hasRole('STUDENT')")
    public SimulationReportDto report(@PathVariable Long attemptId, Authentication auth) {
        return service.report(auth.getName(), attemptId);
    }

    @GetMapping("/api/student/simulations/{attemptId}/self-grade")
    @PreAuthorize("hasRole('STUDENT')")
    public SelfGradeSheetDto selfGradeSheet(@PathVariable Long attemptId, Authentication auth) {
        return service.selfGradeSheet(auth.getName(), attemptId);
    }

    @PostMapping("/api/student/simulations/{attemptId}/self-grade")
    @PreAuthorize("hasRole('STUDENT')")
    public SimulationReportDto selfGrade(@PathVariable Long attemptId, @RequestBody SelfGradeRequest request,
                                         Authentication auth) {
        return service.selfGrade(auth.getName(), attemptId, request);
    }

    /** Seconds per question since the last call (deltas, by item id); capped by the server at the real time. */
    @PutMapping("/api/quiz/attempts/{attemptId}/time")
    @PreAuthorize("hasRole('STUDENT')")
    public void time(@PathVariable Long attemptId, @RequestBody Map<Long, Integer> seconds, Authentication auth) {
        service.addTime(auth.getName(), attemptId, seconds);
    }

    @GetMapping("/api/parent/children/{studentId}/simulations")
    @PreAuthorize("hasRole('PARENT')")
    public List<SimulationSummaryDto> child(@PathVariable Long studentId, Authentication auth) {
        return service.summaries(parentService.ownChild(auth.getName(), studentId).getId());
    }

    @GetMapping("/api/admin/students/{studentId}/simulations")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public List<SimulationSummaryDto> student(@PathVariable Long studentId) {
        scope.requireStudent(studentId);
        return service.summaries(studentId);
    }

    @GetMapping("/api/admin/classes/{classId}/simulation-settings")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public SimulationSettingsDto settings(@PathVariable Long classId) {
        scope.requireClass(classId);
        return service.settings(classId);
    }

    @PutMapping("/api/admin/classes/{classId}/simulation-settings")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public SimulationSettingsDto updateSettings(@PathVariable Long classId, @RequestBody SimulationSettingsDto request) {
        scope.requireClass(classId);
        return service.updateSettings(classId, request);
    }
}
