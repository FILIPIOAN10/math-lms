package ro.mathlms.monitoring;

import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import jakarta.validation.Valid;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.EnumMap;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Errors from people's browsers, which no server metric sees: one log line each ("Browser error") and the counter
 * {@code client_errors_total}, whose alerts are in monitoring/alert-rules.yml. Open to anyone, since the sign-in page can
 * break too; the rate limit bounds it. Kept without the person: only their role, and what could name them is masked.
 */
@RestController
public class ClientErrorController {

    private static final Logger log = LoggerFactory.getLogger(ClientErrorController.class);

    private static final Pattern EMAIL = Pattern.compile("[\\w.+-]{1,64}@[\\w-]{1,63}(\\.[\\w-]{1,63})+");
    /** What follows ? or # in an address: the links from emails carry their code there. */
    private static final Pattern QUERY = Pattern.compile("(?<=[\\w/])[?#][^\\s:)]+=[^\\s:)]*");
    private static final Pattern PAPER_CODE = Pattern.compile("(?<=/p/)[^/\\s:)]+");
    private static final Pattern LINE_BREAKS = Pattern.compile("\\s*\\R\\s*");
    private static final Pattern CONTROL = Pattern.compile("\\p{Cntrl}");

    private final Map<ClientErrorReport.Kind, Counter> counters = new EnumMap<>(ClientErrorReport.Kind.class);

    public ClientErrorController(MeterRegistry meterRegistry) {
        // Registered at 0 now: Prometheus sees no increase in a counter that first appears at 1.
        for (ClientErrorReport.Kind kind : ClientErrorReport.Kind.values()) {
            counters.put(kind, meterRegistry.counter("client_errors", "kind", kind.name().toLowerCase(Locale.ROOT)));
        }
    }

    @PostMapping("/api/public/client-errors")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void report(@Valid @RequestBody ClientErrorReport report, Authentication authentication,
                       @RequestHeader(value = HttpHeaders.USER_AGENT, defaultValue = "") String browser) {
        counters.get(report.kind()).increment();
        log.warn("Browser error {} on {} as {}: {} [{}] {}", report.kind(), clean(report.page()), role(authentication),
                clean(report.message()), clean(browser.substring(0, Math.min(browser.length(), 200))), clean(report.stack()));
    }

    private static String role(Authentication authentication) {
        return authentication == null ? "nobody" : authentication.getAuthorities().stream()
                .map(GrantedAuthority::getAuthority)
                .filter(a -> a != null && a.startsWith("ROLE_") && !a.equals("ROLE_ANONYMOUS"))
                .map(a -> a.substring("ROLE_".length()))
                .findFirst().orElse("nobody");
    }

    /** One line (nobody forges a log line of their own), with no email address and no code from a link. */
    static String clean(String text) {
        if (text == null) {
            return "";
        }
        String line = CONTROL.matcher(LINE_BREAKS.matcher(text.strip()).replaceAll(" | ")).replaceAll(" ");
        line = QUERY.matcher(line).replaceAll("");
        line = PAPER_CODE.matcher(line).replaceAll("***");
        return EMAIL.matcher(line).replaceAll("***");
    }
}
