package ro.mathlms.monitoring;

import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import ro.mathlms.monitoring.UsageDtos.UsageReport;
import ro.mathlms.monitoring.UsageDtos.UsageSummaryDto;

/**
 * What the app is used for, in numbers per day: which pages are opened, how many tests are started and handed in. Of the
 * person only the role is kept, read from their session, not from the request.
 */
@RestController
public class UsageController {

    private static final int MAX_DAYS = 365;

    private final UsageCounts counts;

    public UsageController(UsageCounts counts) {
        this.counts = counts;
    }

    @PostMapping("/api/usage")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void report(@Valid @RequestBody UsageReport report, Authentication authentication) {
        counts.add(role(authentication), report.events());
    }

    @GetMapping("/api/admin/usage")
    @PreAuthorize("hasRole('ADMIN')")
    public UsageSummaryDto summary(@RequestParam(defaultValue = "30") int days) {
        return counts.summary(Math.clamp(days, 1, MAX_DAYS));
    }

    /** NONE: an account still waiting for approval has no role yet. */
    private static String role(Authentication authentication) {
        return authentication.getAuthorities().stream()
                .map(GrantedAuthority::getAuthority)
                .filter(a -> a != null && a.startsWith("ROLE_"))
                .map(a -> a.substring("ROLE_".length()))
                .findFirst().orElse("NONE");
    }
}
