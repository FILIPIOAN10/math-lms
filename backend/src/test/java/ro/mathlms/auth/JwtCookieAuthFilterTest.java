package ro.mathlms.auth;

import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import ro.mathlms.user.ConsentPolicy;
import ro.mathlms.user.ConsentState;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class JwtCookieAuthFilterTest {

    private final UserRepository userRepository = mock(UserRepository.class);
    private JwtService jwtService;
    private JwtCookieAuthFilter filter;

    @BeforeEach
    void setUp() {
        AuthProperties properties = new AuthProperties(
                List.of("profesor@gmail.com"),
                List.of(),
                "test-secret-at-least-32-characters-long!!",
                60);
        jwtService = new JwtService(properties);
        filter = new JwtCookieAuthFilter(jwtService, userRepository, new ConsentPolicy(true));
    }

    @AfterEach
    void clearContext() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void activeTokenPopulatesRoleAndStatusAuthorities() throws Exception {
        User user = User.registerGoogle("google-123", "ana@scoala.ro", "Ana Pop", Role.STUDENT);
        user.changeConsent(ConsentState.GIVEN, false);

        Authentication authentication = authenticateWithTokenFor(user);

        assertThat(authentication).isNotNull();
        assertThat(authentication.getName()).isEqualTo("ana@scoala.ro");
        assertThat(authorityNames(authentication))
                .containsExactlyInAnyOrder("ROLE_STUDENT", "STATUS_ACTIVE");
    }

    @Test
    void aStudentWithoutTheAgreementIsSignedInWithNeitherRoleNorStatus() throws Exception {
        User student = User.registerGoogle("google-123", "ana@scoala.ro", "Ana Pop", Role.STUDENT);

        for (ConsentState state : List.of(ConsentState.NOT_ASKED, ConsentState.WAITING, ConsentState.REFUSED)) {
            student.changeConsent(state, false);

            assertThat(authorityNames(authenticateWithTokenFor(student))).as(state.name()).containsExactly("CONSENT_NEEDED");
            SecurityContextHolder.clearContext();
        }
    }

    @Test
    void nobodyButAStudentIsAskedForAnAgreement() throws Exception {
        User teacher = User.registerGoogle("google-9", "ana@scoala.ro", "Ana Pop", Role.TEACHER);

        assertThat(authorityNames(authenticateWithTokenFor(teacher)))
                .containsExactlyInAnyOrder("ROLE_TEACHER", "STATUS_ACTIVE");
    }

    @Test
    void pendingRolelessTokenPopulatesStatusButNoRole() throws Exception {
        User pending = User.registerLocal("ana@scoala.ro", "Ana Pop", "HASH", Role.STUDENT);

        Authentication authentication = authenticateWithTokenFor(pending);

        assertThat(authentication).isNotNull();
        assertThat(authorityNames(authentication)).containsExactly("STATUS_PENDING_VERIFICATION");
        assertThat(authorityNames(authentication)).noneMatch(name -> name.startsWith("ROLE_"));
    }

    @Test
    void noCookieLeavesContextUnauthenticated() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest();

        filter.doFilter(request, new MockHttpServletResponse(), new MockFilterChain());

        assertThat(SecurityContextHolder.getContext().getAuthentication()).isNull();
    }

    /** The cookie says who signed in; what they may do is read from their account at every request. */
    @Test
    void theRoleComesFromTheAccountNotFromTheToken() throws Exception {
        User user = User.registerGoogle("google-123", "ana@scoala.ro", "Ana Pop", Role.STUDENT);
        String token = jwtService.generateToken(user);
        User nowATeacher = User.registerGoogle("google-123", "ana@scoala.ro", "Ana Pop", Role.TEACHER);

        assertThat(authorityNames(authenticate(token, nowATeacher)))
                .containsExactlyInAnyOrder("ROLE_TEACHER", "STATUS_ACTIVE");
    }

    @Test
    void aTokenFromBeforeSigningOutEverywhereIsRefused() throws Exception {
        User user = User.registerGoogle("google-123", "ana@scoala.ro", "Ana Pop", Role.STUDENT);
        String token = jwtService.generateToken(user);
        user.invalidateAccessTokens();

        assertThat(authenticate(token, user)).isNull();
    }

    @Test
    void aTokenOfAnErasedOrMissingAccountIsRefused() throws Exception {
        User user = User.registerGoogle("google-123", "ana@scoala.ro", "Ana Pop", Role.STUDENT);
        String token = jwtService.generateToken(user);
        assertThat(authenticate(token, null)).isNull();

        user.erase("sters@exemplu.invalid", "Cont șters");
        assertThat(authenticate(token, user)).isNull();
    }

    private Authentication authenticateWithTokenFor(User user) throws Exception {
        return authenticate(jwtService.generateToken(user), user);
    }

    /** What a request with this cookie is signed in as, when {@code account} is what the database holds now. */
    private Authentication authenticate(String token, User account) throws Exception {
        when(userRepository.findByEmail("ana@scoala.ro")).thenReturn(Optional.ofNullable(account));
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setCookies(new Cookie(JwtCookieSuccessHandler.COOKIE_NAME, token));

        filter.doFilter(request, new MockHttpServletResponse(), new MockFilterChain());

        return SecurityContextHolder.getContext().getAuthentication();
    }

    private static List<String> authorityNames(Authentication authentication) {
        return authentication.getAuthorities().stream()
                .map(GrantedAuthority::getAuthority)
                .toList();
    }
}
