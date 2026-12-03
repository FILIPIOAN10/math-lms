package ro.mathlms.calendar;

import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;

/** Private calendar event API and the bearer-token iCalendar feed. */
@RestController
public class CalendarController {
    private final CalendarService service;

    public CalendarController(CalendarService service) {
        this.service = service;
    }

    @PreAuthorize("hasAnyRole('ADMIN','TEACHER','STUDENT','PARENT')")
    @GetMapping("/api/calendar/events")
    public List<CalendarEventDto> events(@RequestParam LocalDate from, @RequestParam LocalDate to,
                                         @RequestParam(required = false) Long studentId, Authentication authentication) {
        return service.events(authentication.getName(), from, to, studentId);
    }

    @PreAuthorize("hasAnyRole('ADMIN','TEACHER','STUDENT','PARENT')")
    @GetMapping("/api/calendar/subscription")
    public CalendarDtos.SubscriptionStatus subscription(Authentication authentication) {
        return service.subscriptionStatus(authentication.getName());
    }

    @PreAuthorize("hasAnyRole('ADMIN','TEACHER','STUDENT','PARENT')")
    @PostMapping("/api/calendar/subscription")
    public CalendarDtos.SubscriptionLink issueSubscription(Authentication authentication) {
        return service.issueSubscription(authentication.getName());
    }

    @PreAuthorize("hasAnyRole('ADMIN','TEACHER','STUDENT','PARENT')")
    @DeleteMapping("/api/calendar/subscription")
    public ResponseEntity<Void> revokeSubscription(Authentication authentication) {
        service.revokeSubscription(authentication.getName());
        return ResponseEntity.noContent().build();
    }

    /** The token is the credential. Revocation makes the next provider refresh return 404. */
    @GetMapping(value = "/api/calendar/feed/{token}.ics", produces = "text/calendar;charset=UTF-8")
    public ResponseEntity<String> feed(@PathVariable String token) {
        String content = service.feed(token);
        return ResponseEntity.ok().contentType(MediaType.parseMediaType("text/calendar;charset=UTF-8"))
                .cacheControl(CacheControl.maxAge(java.time.Duration.ofMinutes(15)).cachePrivate())
                .header("X-Content-Type-Options", "nosniff")
                .header("Referrer-Policy", "no-referrer")
                .header(HttpHeaders.CONTENT_DISPOSITION, "inline; filename=math-lms.ics").body(content);
    }
}
