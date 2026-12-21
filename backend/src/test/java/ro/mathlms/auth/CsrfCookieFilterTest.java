package ro.mathlms.auth;

import jakarta.servlet.FilterChain;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.web.csrf.CsrfToken;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

class CsrfCookieFilterTest {

    private final CsrfCookieFilter filter = new CsrfCookieFilter();

    @Test
    void readsTheDeferredTokenSoTheCookieIsWrittenThenGoesOn() throws Exception {
        CsrfToken token = mock(CsrfToken.class);
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/me");
        request.setAttribute(CsrfToken.class.getName(), token);
        MockHttpServletResponse response = new MockHttpServletResponse();
        FilterChain chain = mock(FilterChain.class);

        filter.doFilter(request, response, chain);

        verify(token).getToken();
        verify(chain).doFilter(request, response);
    }

    @Test
    void withoutATokenTheRequestStillGoesOn() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/me");
        MockHttpServletResponse response = new MockHttpServletResponse();
        FilterChain chain = mock(FilterChain.class);

        filter.doFilter(request, response, chain);

        verify(chain).doFilter(request, response);
    }

    @Test
    void doesNotTouchTheResponseItself() throws Exception {
        CsrfToken token = mock(CsrfToken.class);
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/x");
        request.setAttribute(CsrfToken.class.getName(), token);
        MockHttpServletResponse response = mock(MockHttpServletResponse.class);

        filter.doFilter(request, response, mock(FilterChain.class));

        verifyNoInteractions(response);
    }
}
