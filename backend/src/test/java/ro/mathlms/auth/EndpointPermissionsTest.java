package ro.mathlms.auth;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.ApplicationContext;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.authorization.AuthorizationResult;
import org.springframework.security.authorization.method.PreAuthorizeAuthorizationManager;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.AuthorityUtils;
import org.springframework.security.util.SimpleMethodInvocation;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.intercept.AuthorizationFilter;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;
import ro.mathlms.TestcontainersConfiguration;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Who may call each endpoint, compared with the reviewed table in endpoint-permissions.txt. Asks the two rules that
 * decide it in production, SecurityConfig's URL rules and the handler's {@code @PreAuthorize}, for each kind of
 * caller. A new endpoint, or a rule that changed, fails here until its line in the table is changed on purpose: the
 * failure prints the lines to put there. Whose data a caller of the right kind may reach is OwnershipTest's job.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class EndpointPermissionsTest {

    private static final Path TABLE = Path.of("src/test/resources/endpoint-permissions.txt");

    /**
     * WAITING = signed in, not approved yet; NO_CONSENT = a student whose account has no agreement yet
     * (JwtCookieAuthFilter gives the first only its status and the second only CONSENT_NEEDED).
     */
    private static final Map<String, Authentication> CALLERS = new LinkedHashMap<>();

    static {
        CALLERS.put("ANYONE", new AnonymousAuthenticationToken("key", "anonymousUser",
                AuthorityUtils.createAuthorityList("ROLE_ANONYMOUS")));
        CALLERS.put("WAITING", signedIn("STATUS_PENDING_APPROVAL"));
        CALLERS.put("NO_CONSENT", signedIn("CONSENT_NEEDED"));
        for (String role : List.of("STUDENT", "PARENT", "TEACHER", "PRINCIPAL", "ADMIN")) {
            CALLERS.put(role, signedIn("ROLE_" + role, "STATUS_ACTIVE"));
        }
    }

    @Autowired
    @Qualifier("requestMappingHandlerMapping")
    private RequestMappingHandlerMapping mapping;

    @Autowired
    private SecurityFilterChain securityFilterChain;

    @Autowired
    private ApplicationContext context;

    private final PreAuthorizeAuthorizationManager methodRules = new PreAuthorizeAuthorizationManager();

    @Test
    void everyEndpointIsOpenToExactlyTheCallersInTheTable() throws IOException {
        Map<String, String> expected = new TreeMap<>();
        for (String line : Files.readAllLines(TABLE)) {
            if (!line.isBlank() && !line.startsWith("#")) {
                String[] parts = line.split("\\|");
                assertThat(expected.put(parts[0].strip(), parts[1].strip())).as("listed twice: " + parts[0]).isNull();
            }
        }
        Map<String, String> actual = actual();
        assertThat(actual).hasSizeGreaterThan(350);

        List<String> problems = new ArrayList<>();
        actual.forEach((endpoint, who) -> {
            String listed = expected.get(endpoint);
            if (listed == null) {
                problems.add("not in the table:  " + line(endpoint, who));
            } else if (!listed.equals(who)) {
                problems.add("the table says '" + listed + "', the app:  " + line(endpoint, who));
            }
        });
        expected.keySet().stream().filter(e -> !actual.containsKey(e)).forEach(e -> problems.add("no such endpoint:  " + e));
        assertThat(problems).as("review each one, then change " + TABLE).isEmpty();
    }

    private Map<String, String> actual() {
        Map<String, String> actual = new TreeMap<>();
        mapping.getHandlerMethods().forEach((info, handler) -> {
            for (String pattern : info.getPatternValues()) {
                if (!pattern.startsWith("/api/")) {
                    continue;
                }
                for (RequestMethod method : info.getMethodsCondition().getMethods()) {
                    String who = String.join(" ", CALLERS.entrySet().stream()
                            .filter(c -> mayCall(c.getValue(), method.name(), pattern, handler)).map(Map.Entry::getKey).toList());
                    actual.put(pattern + " " + method, who.isEmpty() ? "NOBODY" : who);
                }
            }
        });
        return actual;
    }

    private boolean mayCall(Authentication caller, String method, String pattern, HandlerMethod handler) {
        AuthorizationFilter urlRules = securityFilterChain.getFilters().stream()
                .filter(AuthorizationFilter.class::isInstance).map(AuthorizationFilter.class::cast).findFirst().orElseThrow();
        MockHttpServletRequest request = new MockHttpServletRequest(method, pattern.replaceAll("\\{[^}]+}", "1"));
        AuthorizationResult byUrl = urlRules.getAuthorizationManager().authorize(() -> caller, request);
        if (byUrl == null || !byUrl.isGranted()) {
            return false;
        }
        Object controller = handler.getBean() instanceof String name ? context.getBean(name) : handler.getBean();
        AuthorizationResult byMethod = methodRules.authorize(() -> caller, new SimpleMethodInvocation(controller,
                handler.getMethod(), new Object[handler.getMethod().getParameterCount()]));
        return byMethod == null || byMethod.isGranted();
    }

    private static String line(String endpoint, String who) {
        return endpoint + " | " + who;
    }

    private static Authentication signedIn(String... authorities) {
        return new UsernamePasswordAuthenticationToken("someone@scoala.ro", null, AuthorityUtils.createAuthorityList(authorities));
    }
}
