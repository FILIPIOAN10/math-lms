package ro.mathlms.auth;

import io.jsonwebtoken.JwtException;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.Authentication;
import ro.mathlms.user.AccountStatus;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import static org.mockito.ArgumentMatchers.anyString;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class AuthControllerTest {

    private final UserRepository userRepository = mock(UserRepository.class);
    private final RegistrationService registrationService = mock(RegistrationService.class);
    private final EmailService emailService = mock(EmailService.class);
    private final VerificationTokenService verificationTokenService = mock(VerificationTokenService.class);
    private final LoginService loginService = mock(LoginService.class);
    private final JwtCookieFactory jwtCookieFactory = mock(JwtCookieFactory.class);
    private final PasswordResetService passwordResetService = mock(PasswordResetService.class);
    private final RefreshTokenService refreshTokenService = mock(RefreshTokenService.class);
    private final ro.mathlms.audit.SecurityAuditLog securityAuditLog = mock(ro.mathlms.audit.SecurityAuditLog.class);
    private final LoginAccountRateLimiter loginLimiter = mock(LoginAccountRateLimiter.class);
    private final org.springframework.mock.web.MockHttpServletRequest servletRequest = new org.springframework.mock.web.MockHttpServletRequest();
    private final AuthController controller = new AuthController(
            userRepository, registrationService, emailService, verificationTokenService,
            loginService, jwtCookieFactory, passwordResetService, refreshTokenService,
            mock(TwoFactorService.class), mock(MfaChallenges.class), securityAuditLog, loginLimiter,
            new ro.mathlms.user.ConsentPolicy(true));

    @BeforeEach
    void logoutCookieFromTheFactory() {
        // The real shape of factory.expired() (JwtCookieFactoryTest checks its attributes).
        ResponseCookie expired = ResponseCookie.from(JwtCookieSuccessHandler.COOKIE_NAME, "")
                .httpOnly(true).maxAge(0).build();
        when(jwtCookieFactory.expired()).thenReturn(expired);
    }

    @Test
    void meReturnsUserWhenAuthenticated() {
        Authentication auth = mock(Authentication.class);
        when(auth.getName()).thenReturn("profesor@gmail.com");
        when(userRepository.findByEmail("profesor@gmail.com"))
                .thenReturn(Optional.of(new User("profesor@gmail.com", "Prof Ion", Role.ADMIN)));

        ResponseEntity<UserDto> response = controller.me(auth);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody()).isNotNull();
        assertThat(response.getBody().email()).isEqualTo("profesor@gmail.com");
        assertThat(response.getBody().role()).isEqualTo(Role.ADMIN);
    }

    @Test
    void meExposesStatusForPendingRolelessAccount() {
        Authentication auth = mock(Authentication.class);
        when(auth.getName()).thenReturn("ana@scoala.ro");
        User pending = User.registerLocal("ana@scoala.ro", "Ana Pop", "HASH", Role.STUDENT);
        when(userRepository.findByEmail("ana@scoala.ro")).thenReturn(Optional.of(pending));

        ResponseEntity<UserDto> response = controller.me(auth);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody()).isNotNull();
        assertThat(response.getBody().status()).isEqualTo(AccountStatus.PENDING_VERIFICATION);
        assertThat(response.getBody().role()).isNull();
    }

    @Test
    void meReturns401WhenNoAuthentication() {
        ResponseEntity<UserDto> response = controller.me(null);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    void meReturns401WhenUserNotInDatabase() {
        Authentication auth = mock(Authentication.class);
        when(auth.getName()).thenReturn("fantoma@gmail.com");
        when(userRepository.findByEmail("fantoma@gmail.com")).thenReturn(Optional.empty());

        ResponseEntity<UserDto> response = controller.me(auth);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    void logoutClearsCookieAndRevokesRefreshSession() {
        when(refreshTokenService.cleanRefreshCookie())
                .thenReturn(ResponseCookie.from(RefreshTokenService.REFRESH_COOKIE_NAME, "").maxAge(0).build());
        MockHttpServletResponse servletResponse = new MockHttpServletResponse();

        controller.logout(new MockHttpServletRequest(), servletResponse);

        Cookie cookie = servletResponse.getCookie(JwtCookieSuccessHandler.COOKIE_NAME);
        assertThat(cookie).isNotNull();
        assertThat(cookie.getMaxAge()).isZero();
        assertThat(cookie.getValue()).isEmpty();
        assertThat(cookie.isHttpOnly()).isTrue();
        verify(refreshTokenService).revokeByToken(any());
    }

    // --- Step 1.6f: register + verify-email ---

    @Test
    void registerUsesTheInviteThenSendsVerificationEmail() {
        RegisterRequest request = new RegisterRequest(
                "ana@scoala.ro", "Ana Pop", "parola123", "INVITE");
        User created = User.registerLocal("ana@scoala.ro", "Ana Pop", "HASH", Role.STUDENT);
        when(registrationService.registerWithInvite("ana@scoala.ro", "Ana Pop", "parola123", "INVITE"))
                .thenReturn(created);
        when(verificationTokenService.generate("ana@scoala.ro", TokenPurpose.VERIFY_EMAIL))
                .thenReturn("TOKEN");

        ResponseEntity<Void> response = controller.register(request);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        verify(emailService).sendVerificationEmail("ana@scoala.ro", "TOKEN");
    }

    @Test
    void registerWithAnInvalidInviteSendsNoEmail() {
        RegisterRequest request = new RegisterRequest(
                "ana@scoala.ro", "Ana Pop", "parola123", "BAD");
        when(registrationService.registerWithInvite(anyString(), anyString(), anyString(), eq("BAD")))
                .thenThrow(new JwtException("bad invite"));

        assertThatThrownBy(() -> controller.register(request))
                .isInstanceOf(JwtException.class);

        verify(emailService, never()).sendVerificationEmail(anyString(), anyString());
    }

    @Test
    void verifyEmailAnswersWithTheAccountsNewStatus() {
        User user = User.registerLocal("ana@scoala.ro", "Ana Pop", "HASH", Role.STUDENT);
        user.verifyEmail();
        when(verificationTokenService.verify("TOKEN", TokenPurpose.VERIFY_EMAIL))
                .thenReturn("ana@scoala.ro");
        when(registrationService.verifyEmail("ana@scoala.ro")).thenReturn(user);

        ResponseEntity<VerifyEmailResponse> response = controller.verifyEmail("TOKEN");

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody()).isEqualTo(new VerifyEmailResponse(AccountStatus.PENDING_APPROVAL));
    }

    @Test
    void verifyEmailFailsWhenTokenHasNoAccount() {
        when(verificationTokenService.verify("TOKEN", TokenPurpose.VERIFY_EMAIL))
                .thenReturn("fantoma@scoala.ro");
        when(registrationService.verifyEmail("fantoma@scoala.ro")).thenThrow(new JwtException("No account"));

        assertThatThrownBy(() -> controller.verifyEmail("TOKEN"))
                .isInstanceOf(JwtException.class);
    }

    @Test
    void verifyEmailPropagatesInvalidToken() {
        when(verificationTokenService.verify(eq("BAD"), any()))
                .thenThrow(new JwtException("bad token"));

        assertThatThrownBy(() -> controller.verifyEmail("BAD"))
                .isInstanceOf(JwtException.class);
        verify(registrationService, never()).verifyEmail(anyString());
    }

    // --- Step 1.6g: local login ---

    @Test
    void loginIssuesCookieAndReturnsUser() {
        User user = new User("ana@scoala.ro", "Ana Pop", Role.STUDENT);
        ResponseCookie authCookie = ResponseCookie.from(JwtCookieSuccessHandler.COOKIE_NAME, "JWT").build();
        when(loginService.authenticate("ana@scoala.ro", "parola123")).thenReturn(user);
        when(jwtCookieFactory.create(user)).thenReturn(authCookie);
        when(refreshTokenService.createSession("ana@scoala.ro")).thenReturn("RT");
        when(refreshTokenService.refreshCookie("RT"))
                .thenReturn(ResponseCookie.from(RefreshTokenService.REFRESH_COOKIE_NAME, "RT").build());
        MockHttpServletResponse servletResponse = new MockHttpServletResponse();

        ResponseEntity<UserDto> response = controller.login(
                new LoginRequest("ana@scoala.ro", "parola123"), servletRequest, servletResponse);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody()).isNotNull();
        assertThat(response.getBody().email()).isEqualTo("ana@scoala.ro");
        assertThat(servletResponse.getCookie(JwtCookieSuccessHandler.COOKIE_NAME)).isNotNull();
    }

    @Test
    void loginPropagatesAuthenticationFailure() {
        when(loginService.authenticate(anyString(), anyString()))
                .thenThrow(AccountNotActiveException.emailNotVerified());
        MockHttpServletResponse servletResponse = new MockHttpServletResponse();

        assertThatThrownBy(() -> controller.login(
                new LoginRequest("ana@scoala.ro", "parola123"), servletRequest, servletResponse))
                .isInstanceOf(AccountNotActiveException.class);

        assertThat(servletResponse.getCookie(JwtCookieSuccessHandler.COOKIE_NAME)).isNull();
    }

    @Test
    void aWrongPasswordIsCountedAgainstTheAccountAndJournalled() {
        when(loginService.authenticate(anyString(), anyString()))
                .thenThrow(new org.springframework.security.authentication.BadCredentialsException("Invalid credentials"));

        assertThatThrownBy(() -> controller.login(new LoginRequest("ana@scoala.ro", "gresit"), servletRequest, new MockHttpServletResponse()))
                .isInstanceOf(org.springframework.security.authentication.BadCredentialsException.class);

        verify(loginLimiter).recordFailure("ana@scoala.ro", servletRequest);
        verify(securityAuditLog).recordForEmail(ro.mathlms.audit.AuditAction.LOGIN_FAILED, "ana@scoala.ro",
                "Date de conectare respinse");
    }

    @Test
    void aBlockedAccountIsRefusedBeforeThePasswordIsEvenChecked() {
        org.mockito.Mockito.doThrow(new LoginRateLimitExceededException(600))
                .when(loginLimiter).requireNotBlocked("ana@scoala.ro", servletRequest);

        assertThatThrownBy(() -> controller.login(new LoginRequest("ana@scoala.ro", "parola123"), servletRequest, new MockHttpServletResponse()))
                .isInstanceOf(LoginRateLimitExceededException.class);

        verify(loginService, never()).authenticate(anyString(), anyString());
    }

    // --- Step 1.6h: forgot / reset password ---

    @Test
    void forgotPasswordAlwaysReturnsOkAndDelegates() {
        ResponseEntity<Void> response =
                controller.forgotPassword(new ForgotPasswordRequest("ana@scoala.ro"));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        verify(passwordResetService).requestReset("ana@scoala.ro");
    }

    @Test
    void resetPasswordDelegatesAndReturnsNoContent() {
        ResponseEntity<Void> response =
                controller.resetPassword(new ResetPasswordRequest("RESET", "parolaNoua1"));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        verify(passwordResetService).resetPassword("RESET", "parolaNoua1");
    }

    // --- refresh-token rotation + sessions ---

    @Test
    void refreshRotatesTokenAndIssuesFreshCookies() {
        User user = new User("ana@scoala.ro", "Ana Pop", Role.STUDENT);
        when(refreshTokenService.readRefreshCookie(any())).thenReturn("OLD");
        when(refreshTokenService.rotate("OLD"))
                .thenReturn(new RefreshTokenService.Rotation("ana@scoala.ro", "NEW"));
        when(userRepository.findByEmail("ana@scoala.ro")).thenReturn(Optional.of(user));
        when(jwtCookieFactory.create(user)).thenReturn(ResponseCookie.from(JwtCookieSuccessHandler.COOKIE_NAME, "JWT").build());
        when(refreshTokenService.refreshCookie("NEW"))
                .thenReturn(ResponseCookie.from(RefreshTokenService.REFRESH_COOKIE_NAME, "NEW").build());
        MockHttpServletResponse servletResponse = new MockHttpServletResponse();

        ResponseEntity<UserDto> response = controller.refresh(new MockHttpServletRequest(), servletResponse);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody().email()).isEqualTo("ana@scoala.ro");
        assertThat(servletResponse.getCookie(JwtCookieSuccessHandler.COOKIE_NAME)).isNotNull();
    }

    @Test
    void refreshRejectsErasedAccount() {
        User user = new User("ana@scoala.ro", "Ana Pop", Role.STUDENT);
        org.springframework.test.util.ReflectionTestUtils.setField(user, "erased", true);
        when(refreshTokenService.readRefreshCookie(any())).thenReturn("OLD");
        when(refreshTokenService.rotate("OLD"))
                .thenReturn(new RefreshTokenService.Rotation("ana@scoala.ro", "NEW"));
        when(userRepository.findByEmail("ana@scoala.ro")).thenReturn(Optional.of(user));

        assertThatThrownBy(() -> controller.refresh(new MockHttpServletRequest(), new MockHttpServletResponse()))
                .isInstanceOf(InvalidRefreshTokenException.class);
    }

    @Test
    void sessionsDelegatesToService() {
        Authentication auth = mock(Authentication.class);
        when(auth.getName()).thenReturn("ana@scoala.ro");
        when(refreshTokenService.readRefreshCookie(any())).thenReturn("CUR");
        DeviceSessionResponse s = new DeviceSessionResponse("sid", "Desktop - Chrome", "127.0.0.1", 1L, 2L, true);
        when(refreshTokenService.listSessions("ana@scoala.ro", "CUR")).thenReturn(java.util.List.of(s));

        assertThat(controller.sessions(auth, new MockHttpServletRequest())).containsExactly(s);
    }

    @Test
    void revokeSessionDelegatesAndReturns204() {
        Authentication auth = mock(Authentication.class);
        when(auth.getName()).thenReturn("ana@scoala.ro");

        ResponseEntity<Void> response = controller.revokeSession("sid", auth);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        verify(refreshTokenService).revokeSession("ana@scoala.ro", "sid");
    }

    @Test
    void logoutAllRevokesEverySessionAndClearsCookies() {
        Authentication auth = mock(Authentication.class);
        when(auth.getName()).thenReturn("ana@scoala.ro");
        when(refreshTokenService.cleanRefreshCookie())
                .thenReturn(ResponseCookie.from(RefreshTokenService.REFRESH_COOKIE_NAME, "").maxAge(0).build());
        MockHttpServletResponse servletResponse = new MockHttpServletResponse();

        ResponseEntity<Void> response = controller.logoutAll(auth, servletResponse);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        verify(refreshTokenService).revokeAll("ana@scoala.ro");
        assertThat(servletResponse.getCookie(JwtCookieSuccessHandler.COOKIE_NAME)).isNotNull();
    }
}
