package ro.mathlms.live;

import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import ro.mathlms.live.LiveDtos.AcceptedDto;
import ro.mathlms.live.LiveDtos.AnswerRequest;
import ro.mathlms.live.LiveDtos.ExitTicketRequest;
import ro.mathlms.live.LiveDtos.JoinRequest;
import ro.mathlms.live.LiveDtos.JoinedDto;
import ro.mathlms.live.LiveDtos.ReportDto;
import ro.mathlms.live.LiveDtos.RunningDto;
import ro.mathlms.live.LiveDtos.StartRequest;
import ro.mathlms.live.LiveDtos.StartedDto;
import ro.mathlms.live.LiveDtos.StudentStateDto;
import ro.mathlms.live.LiveDtos.TeacherStateDto;

import java.util.List;

/**
 * 7.1: live mode. The teacher's side under {@code /api/admin/live} (their own class: every miss a 404 through
 * TeacherScope); the student's under {@code /api/live} (the class's students, once joined with the code).
 */
@RestController
public class LiveController {

    private final LiveSessionService service;
    private final ExitTicketService exitTickets;
    private final LiveEvents events;

    public LiveController(LiveSessionService service, ExitTicketService exitTickets, LiveEvents events) {
        this.service = service;
        this.exitTickets = exitTickets;
        this.events = events;
    }

    // --- the teacher ---

    @PostMapping("/api/admin/live")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    @ResponseStatus(HttpStatus.CREATED)
    public StartedDto start(@Valid @RequestBody StartRequest request) {
        return service.start(request);
    }

    @PostMapping("/api/admin/live/exit-ticket")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    @ResponseStatus(HttpStatus.CREATED)
    public StartedDto exitTicket(@Valid @RequestBody ExitTicketRequest request) {
        return exitTickets.start(request);
    }

    @GetMapping("/api/admin/live")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public List<RunningDto> mine() {
        return service.mine();
    }

    @GetMapping("/api/admin/live/{id}/state")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public TeacherStateDto teacherState(@PathVariable Long id) {
        return service.teacherState(id);
    }

    @GetMapping(path = "/api/admin/live/{id}/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public SseEmitter teacherEvents(@PathVariable Long id) {
        service.requireTeacher(id);
        return events.open(id, true);
    }

    @PostMapping("/api/admin/live/{id}/next")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public TeacherStateDto next(@PathVariable Long id) {
        return service.next(id);
    }

    @PostMapping("/api/admin/live/{id}/reveal")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public TeacherStateDto reveal(@PathVariable Long id) {
        return service.reveal(id);
    }

    @PostMapping("/api/admin/live/{id}/reopen")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public TeacherStateDto reopen(@PathVariable Long id) {
        return service.reopen(id);
    }

    @PostMapping("/api/admin/live/{id}/end")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public ReportDto end(@PathVariable Long id) {
        return service.end(id);
    }

    @GetMapping("/api/admin/live/{id}/report")
    @PreAuthorize("hasAnyRole('ADMIN','TEACHER')")
    public ReportDto report(@PathVariable Long id) {
        return service.report(id);
    }

    // --- the student ---

    @PostMapping("/api/live/join")
    @PreAuthorize("hasRole('STUDENT')")
    public JoinedDto join(@Valid @RequestBody JoinRequest request, Authentication auth) {
        return service.join(request.code(), auth.getName());
    }

    @GetMapping("/api/live/{id}/state")
    @PreAuthorize("hasRole('STUDENT')")
    public StudentStateDto state(@PathVariable Long id, Authentication auth) {
        return service.studentState(id, auth.getName());
    }

    @GetMapping(path = "/api/live/{id}/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    @PreAuthorize("hasRole('STUDENT')")
    public SseEmitter studentEvents(@PathVariable Long id, Authentication auth) {
        service.requireJoined(id, auth.getName());
        return events.open(id, false);
    }

    /** „Nu am înțeles”: the teacher sees how many (204). */
    @PostMapping("/api/live/{id}/help")
    @PreAuthorize("hasRole('STUDENT')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void help(@PathVariable Long id, @RequestBody LiveDtos.HelpRequest request, Authentication auth) {
        service.help(id, auth.getName(), request.on());
    }

    @PostMapping("/api/live/{id}/answer")
    @PreAuthorize("hasRole('STUDENT')")
    public AcceptedDto answer(@PathVariable Long id, @Valid @RequestBody AnswerRequest request, Authentication auth) {
        return service.answer(id, auth.getName(), request);
    }
}
