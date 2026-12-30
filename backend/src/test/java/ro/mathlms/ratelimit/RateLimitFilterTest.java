package ro.mathlms.ratelimit;

import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import jakarta.servlet.FilterChain;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import ro.mathlms.common.ClientIp;

import java.time.Duration;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class RateLimitFilterTest {

    private final RedisRateLimitService service = mock(RedisRateLimitService.class);
    private final FilterChain chain = mock(FilterChain.class);
    private final MockHttpServletResponse response = new MockHttpServletResponse();
    private final SimpleMeterRegistry meters = new SimpleMeterRegistry();

    private final RateLimitRule login =
            new RateLimitRule("login", "POST", "/api/auth/login", 5, Duration.ofMinutes(1), RateLimitKeyType.IP);
    private final RateLimitRule upload =
            new RateLimitRule("photo", "POST", "/api/quiz/attempts/*/responses/*/photo", 20, Duration.ofMinutes(1), RateLimitKeyType.USER);

    private RateLimitFilter filter(boolean trustForwardedFor, RateLimitPrincipalResolver resolver) {
        return new RateLimitFilter(service, List.of(login, upload), resolver, new ClientIp(trustForwardedFor), meters);
    }

    private MockHttpServletRequest post(String path) {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", path);
        request.setRemoteAddr("10.0.0.7");
        return request;
    }

    @Test
    void aRequestWithoutAMatchingRuleIsNotCounted() throws Exception {
        filter(false, r -> null).doFilter(new MockHttpServletRequest("GET", "/api/classes"), response, chain);

        verifyNoInteractions(service);
        verify(chain).doFilter(any(), any());
    }

    @Test
    void anAllowedRequestPassesAndCarriesTheRemainingBudget() throws Exception {
        when(service.checkLimit(eq("rate_limit:login:ip:10.0.0.7"), eq(login)))
                .thenReturn(new RateLimitResult(true, 2, 3, 55));

        filter(false, r -> null).doFilter(post("/api/auth/login"), response, chain);

        verify(chain).doFilter(any(), any());
        assertThat(response.getStatus()).isEqualTo(200);
        assertThat(response.getHeader("X-RateLimit-Limit")).isEqualTo("5");
        assertThat(response.getHeader("X-RateLimit-Remaining")).isEqualTo("3");
        assertThat(response.getHeader("Retry-After")).isNull();
    }

    @Test
    void anOverTheLimitRequestGets429WithRetryAfterAndNeverReachesTheApp() throws Exception {
        when(service.checkLimit(eq("rate_limit:login:ip:10.0.0.7"), eq(login)))
                .thenReturn(new RateLimitResult(false, 6, 0, 42));

        filter(false, r -> null).doFilter(post("/api/auth/login"), response, chain);

        verify(chain, never()).doFilter(any(), any());
        assertThat(response.getStatus()).isEqualTo(429);
        assertThat(response.getHeader("Retry-After")).isEqualTo("42");
        assertThat(response.getContentAsString(java.nio.charset.StandardCharsets.UTF_8)).contains("Prea multe cereri").contains("42");
    }

    @Test
    void withRedisDownARouteThatNeedsTheCounterIsRefusedAndNeverReachesTheApp() throws Exception {
        RateLimitRule strict = new RateLimitRule("login", "POST", "/api/auth/login", 5, Duration.ofMinutes(1),
                RateLimitKeyType.IP, true);
        when(service.checkLimit(any(), any())).thenThrow(new RateLimitUnavailableException("Redis is down", null));

        new RateLimitFilter(service, List.of(strict), r -> null, new ClientIp(false), meters)
                .doFilter(post("/api/auth/login"), response, chain);

        verify(chain, never()).doFilter(any(), any());
        assertThat(response.getStatus()).isEqualTo(503);
        assertThat(response.getHeader("Retry-After")).isEqualTo("30");
        assertThat(response.getContentAsString(java.nio.charset.StandardCharsets.UTF_8))
                .contains("temporar indisponibilă").contains("Încearcă din nou");
        assertThat(meters.counter("rate_limit_unavailable", "rule", "login").count()).isEqualTo(1.0);
    }

    @Test
    void withRedisDownAnyOtherRouteStillWorks() throws Exception {
        when(service.checkLimit(any(), any())).thenThrow(new RateLimitUnavailableException("Redis is down", null));

        filter(false, r -> "ana@scoala.ro").doFilter(post("/api/quiz/attempts/5/responses/9/photo"), response, chain);

        verify(chain).doFilter(any(), any());
        assertThat(response.getStatus()).isEqualTo(200);
        assertThat(response.getHeader("X-RateLimit-Remaining")).isNull(); // nothing was counted
    }

    @Test
    void theWaitReadsInTheLargestUnitThatFits() {
        assertThat(RateLimitFilter.waitText(1)).isEqualTo("1 secundă");
        assertThat(RateLimitFilter.waitText(42)).isEqualTo("42 de secunde");
        assertThat(RateLimitFilter.waitText(119)).isEqualTo("119 secunde");
        assertThat(RateLimitFilter.waitText(121)).isEqualTo("3 minute");
        assertThat(RateLimitFilter.waitText(3600)).isEqualTo("60 de minute");
        assertThat(RateLimitFilter.waitText(80_000)).isEqualTo("23 de ore"); // a daily limit, not 80000 seconds
    }

    @Test
    void everyBlockedRequestIsCountedPerRule() throws Exception {
        when(service.checkLimit(any(), any())).thenReturn(new RateLimitResult(false, 6, 0, 42));

        filter(false, r -> null).doFilter(post("/api/auth/login"), response, chain);
        filter(false, r -> null).doFilter(post("/api/auth/login"), new MockHttpServletResponse(), chain);

        assertThat(meters.counter("rate_limit_blocked", "rule", "login").count()).isEqualTo(2.0);
    }

    @Test
    void theMethodMustMatchToo() throws Exception {
        MockHttpServletRequest get = new MockHttpServletRequest("GET", "/api/auth/login");

        filter(false, r -> null).doFilter(get, response, chain);

        verifyNoInteractions(service);
    }

    @Test
    void aSpoofedForwardedForIsIgnoredUnlessTrusted() throws Exception {
        when(service.checkLimit(any(), any())).thenReturn(new RateLimitResult(true, 1, 4, 60));
        MockHttpServletRequest request = post("/api/auth/login");
        request.addHeader("X-Forwarded-For", "6.6.6.6");

        filter(false, r -> null).doFilter(request, response, chain);

        verify(service).checkLimit(eq("rate_limit:login:ip:10.0.0.7"), any());
    }

    @Test
    void behindATrustedProxyTheFirstForwardedAddressIsTheClient() throws Exception {
        when(service.checkLimit(any(), any())).thenReturn(new RateLimitResult(true, 1, 4, 60));
        MockHttpServletRequest request = post("/api/auth/login");
        request.addHeader("X-Forwarded-For", "203.0.113.9, 10.0.0.1");

        filter(true, r -> null).doFilter(request, response, chain);

        verify(service).checkLimit(eq("rate_limit:login:ip:203.0.113.9"), any());
    }

    @Test
    void aUserRuleKeysByTheAuthenticatedUserAndFallsBackToTheIp() throws Exception {
        when(service.checkLimit(any(), any())).thenReturn(new RateLimitResult(true, 1, 19, 60));

        filter(false, r -> "ana@scoala.ro").doFilter(post("/api/quiz/attempts/5/responses/9/photo"), response, chain);
        verify(service).checkLimit(eq("rate_limit:photo:user:ana@scoala.ro"), eq(upload));

        filter(false, r -> null).doFilter(post("/api/quiz/attempts/5/responses/9/photo"), new MockHttpServletResponse(), chain);
        verify(service).checkLimit(eq("rate_limit:photo:ip:10.0.0.7"), eq(upload));
    }
}
