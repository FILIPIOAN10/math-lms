package ro.mathlms.auth;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import ro.mathlms.common.FrontendProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import jakarta.servlet.DispatcherType;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.security.oauth2.client.web.DefaultOAuth2AuthorizationRequestResolver;
import org.springframework.security.oauth2.client.web.HttpSessionOAuth2AuthorizationRequestRepository;
import org.springframework.security.oauth2.client.web.OAuth2AuthorizationRequestResolver;
import org.springframework.security.web.SecurityFilterChain;
import ro.mathlms.monitoring.MetricsTokenAuthorizationManager;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.security.web.authentication.session.NullAuthenticatedSessionStrategy;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfTokenRequestAttributeHandler;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter;
import ro.mathlms.audit.SecurityAuditLog;
import ro.mathlms.user.ConsentPolicy;

@Configuration
@EnableWebSecurity
@EnableMethodSecurity
@EnableConfigurationProperties({FrontendProperties.class, ConsentPolicy.class}) // for the web-slice tests too
public class SecurityConfig {

    /**
     * No inline script, no foreign origins. {@code style-src 'unsafe-inline'} because KaTeX positions formulas with
     * inline styles; {@code img-src} allows data:/blob: for the resized solution photo preview.
     */
    static final String CONTENT_SECURITY_POLICY = "default-src 'self'; img-src 'self' data: blob:; "
            + "style-src 'self' 'unsafe-inline'; font-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";

    /** BCrypt hashing for local (email/password) accounts. */
    @Bean
    PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http,
                                            CustomOidcUserService customOidcUserService,
                                            JwtCookieSuccessHandler jwtCookieSuccessHandler,
                                            JwtCookieAuthFilter jwtCookieAuthFilter,
                                            ClientRegistrationRepository clientRegistrationRepository,
                                            MetricsTokenAuthorizationManager metricsAccess,
                                            SecurityAuditLog securityAuditLog,
                                            FrontendProperties frontend) throws Exception {
        String frontendBaseUrl = frontend.baseUrl();
        OAuth2AuthorizationRequestResolver inviteAwareResolver =
                new InviteAwareAuthorizationRequestResolver(
                        new DefaultOAuth2AuthorizationRequestResolver(
                                clientRegistrationRepository, "/oauth2/authorization"));
        InviteCapturingAuthorizationRequestRepository inviteCapturingRepository =
                new InviteCapturingAuthorizationRequestRepository(
                        new HttpSessionOAuth2AuthorizationRequestRepository());

        // Cookie double-submit CSRF for the browser SPA: the token rides in a JS-readable
        // XSRF-TOKEN cookie and must be echoed as the X-XSRF-TOKEN header on state-changing
        // requests. Exempt are only the ones that cannot carry it: first contact (no cookie yet),
        // those gated by their own single-use token, and refresh, which the SPA sends bare
        // (lib/api/client.ts). Signing out is not among them: another site must not do it.
        CsrfTokenRequestAttributeHandler csrfRequestHandler = new CsrfTokenRequestAttributeHandler();
        csrfRequestHandler.setCsrfRequestAttributeName("_csrf");

        http
                .csrf(csrf -> csrf
                        .csrfTokenRepository(CookieCsrfTokenRepository.withHttpOnlyFalse())
                        .csrfTokenRequestHandler(csrfRequestHandler)
                        // JwtCookieAuthFilter re-authenticates every request, and with STATELESS sessions
                        // SessionManagementFilter treats each one as a fresh login. The default
                        // CsrfAuthenticationStrategy would then rotate the token on every request — deleting
                        // the XSRF-TOKEN cookie on each read, so the SPA's next write carried no token (403).
                        .sessionAuthenticationStrategy(new NullAuthenticatedSessionStrategy())
                        .ignoringRequestMatchers("/api/auth/register", "/api/auth/login", "/api/auth/2fa/verify",
                                "/api/auth/forgot-password", "/api/auth/reset-password", "/api/auth/refresh",
                                "/api/public/**", "/oauth2/**", "/login/**"))
                .sessionManagement(session ->
                        session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                // Response hardening (Phase 6.2). The API only returns JSON/images, so the CSP is strict. The SPA's
                // own HTML is served by nginx in production, which sends the same set (see deploy/nginx.conf).
                // HSTS is only emitted on HTTPS requests; X-Content-Type-Options: nosniff is on by default.
                .headers(headers -> headers
                        .contentSecurityPolicy(csp -> csp.policyDirectives(CONTENT_SECURITY_POLICY))
                        .referrerPolicy(referrer -> referrer.policy(ReferrerPolicyHeaderWriter.ReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN))
                        .httpStrictTransportSecurity(hsts -> hsts.includeSubDomains(true).maxAgeInSeconds(31_536_000))
                        .frameOptions(frame -> frame.deny())
                        // microphone: the teacher's spoken comment, recorded by the app's own page (V139)
                        .permissionsPolicyHeader(permissions -> permissions.policy("geolocation=(), microphone=(self), payment=()")))
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers("/actuator/health", "/actuator/info").permitAll()
                        // Prometheus scrapes with a bearer token; no token configured = nobody can read it.
                        .requestMatchers("/actuator/prometheus").access(metricsAccess)
                        // Boot renders denials by forwarding to /error. That ERROR dispatch re-enters
                        // this chain unauthenticated (OncePerRequestFilter skips error dispatches, so
                        // JwtCookieAuthFilter never runs), so gating it would turn every 403 into a
                        // 401 and hide the real reason a request was refused.
                        .requestMatchers("/error").permitAll()
                        // 7.1: an event stream (SSE) ends in an async dispatch; the request itself was authorized.
                        .dispatcherTypeMatchers(DispatcherType.ASYNC).permitAll()
                        .requestMatchers("/oauth2/**", "/login/**").permitAll()
                        .requestMatchers("/api/auth/register", "/api/auth/verify-email", "/api/auth/login",
                                "/api/auth/forgot-password", "/api/auth/reset-password",
                                // refresh runs on the refresh cookie (access token may be expired), and so does
                                // the activity ping that keeps a session from closing after an idle hour;
                                // logout only clears cookies + revokes the presented refresh token.
                                "/api/auth/refresh", "/api/auth/activity", "/api/auth/logout",
                                // the second step of a sign-in: no session yet, the MFA cookie is the credential
                                "/api/auth/2fa/verify").permitAll()
                        // GDPR erasure is confirmed via an emailed single-purpose token, no session.
                        .requestMatchers("/api/public/gdpr/erase/confirm").permitAll()
                        // The emailed export link: the single-use token is the credential (opened from the mailbox).
                        .requestMatchers(HttpMethod.GET, "/api/public/gdpr/export/download").permitAll()
                        // The register page asks what an invite link is for before the visitor has an account.
                        .requestMatchers(HttpMethod.GET, "/api/public/invites/preview").permitAll()
                        // Calendar providers refresh the bearer-token feed without an LMS session.
                        .requestMatchers(HttpMethod.GET, "/api/calendar/feed/*.ics").permitAll()
                        // The weekly summary email's "stop these emails" link: the signed token names the account.
                        .requestMatchers(HttpMethod.POST, "/api/public/digest/unsubscribe").permitAll()
                        // V127: the privacy page, and a parent's answer from the email (its code is the credential).
                        .requestMatchers(HttpMethod.GET, "/api/public/privacy").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/public/consent/view", "/api/public/consent/answer").permitAll()
                        // An error in anyone's browser, the sign-in page's too: counted and logged, answers nothing.
                        .requestMatchers(HttpMethod.POST, "/api/public/client-errors").permitAll()
                        // Staff area: each controller narrows it further (ADMIN-only, or TEACHER limited by TeacherScope).
                        .requestMatchers("/api/admin/**").hasAnyRole("ADMIN", "TEACHER")
                        // Feature endpoints (content, quiz — Faza 2+) require an approved account.
                        // A PENDING account is authenticated (can read /api/auth/me) but not ACTIVE.
                        // Reads of the content hierarchy are for active accounts (students browse);
                        // writes live under /api/admin/** above and need ADMIN.
                        .requestMatchers(HttpMethod.GET, "/api/classes/**", "/api/books/**",
                                "/api/chapters/**", "/api/exercises/**", "/api/en-chapters/**",
                                "/api/glossary").hasAuthority("STATUS_ACTIVE")
                        .requestMatchers("/api/quiz/**", "/api/content/**", "/api/me/**", "/api/parent/**",
                                "/api/push/**", "/api/messages/**",
                                "/api/calendar/**",
                                "/api/notifications/**", "/api/student/**", "/api/live/**",
                                "/api/principal/**").hasAuthority("STATUS_ACTIVE")
                        .anyRequest().authenticated()
                )
                .oauth2Login(oauth2 -> oauth2
                        .authorizationEndpoint(authz -> authz
                                .authorizationRequestResolver(inviteAwareResolver)
                                .authorizationRequestRepository(inviteCapturingRepository))
                        .userInfoEndpoint(userInfo -> userInfo.oidcUserService(customOidcUserService))
                        .successHandler(jwtCookieSuccessHandler)
                        .failureHandler(new GoogleLoginFailureHandler(frontendBaseUrl, securityAuditLog)))
                .exceptionHandling(ex ->
                        ex.authenticationEntryPoint(new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED)))
                .addFilterBefore(jwtCookieAuthFilter, UsernamePasswordAuthenticationFilter.class)
                .addFilterAfter(new CsrfCookieFilter(), UsernamePasswordAuthenticationFilter.class);

        return http.build();
    }
}
