package ro.mathlms.ratelimit;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The whole chain on real Redis: the 6th login attempt from one address is refused with 429 + Retry-After
 * BEFORE the password is even checked, while another address is unaffected.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(properties = "rate.limit.enabled=true")
@AutoConfigureMockMvc
class RateLimitIntegrationTest {

    private static final AtomicInteger NEXT_HOST = new AtomicInteger(10);

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private UserRepository users;
    @Autowired
    private PasswordEncoder passwordEncoder;

    /** Each test gets its own client address so the Redis counters of earlier tests cannot interfere. */
    private static RequestPostProcessor fromNewAddress() {
        String ip = "10.77.0." + NEXT_HOST.getAndIncrement();
        return request -> {
            request.setRemoteAddr(ip);
            return request;
        };
    }

    private ResultActions login(RequestPostProcessor from, String email, String password) throws Exception {
        return mockMvc.perform(post("/api/auth/login").with(from)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"" + email + "\",\"password\":\"" + password + "\"}"));
    }

    @Test
    void aWholeClassSignsInFromItsSchoolsOneAddress() throws Exception {
        RequestPostProcessor school = fromNewAddress();
        String hash = passwordEncoder.encode("parola-buna-1");
        long run = System.nanoTime();
        for (int i = 0; i < 35; i++) {
            User student = User.registerLocal("elev" + i + "." + run + "@scoala.ro", "Elev", hash, Role.STUDENT);
            student.verifyEmail();
            student.approve(Role.STUDENT);
            users.save(student);
        }

        login(school, "elev0." + run + "@scoala.ro", "gresita").andExpect(status().isUnauthorized()); // a typo is no harm
        for (int i = 0; i < 35; i++) {
            login(school, "elev" + i + "." + run + "@scoala.ro", "parola-buna-1").andExpect(status().isOk());
        }
    }

    @Test
    void onePasswordTriedOnManyAccountsStopsAfterThirtyAndOtherAddressesAreFree() throws Exception {
        RequestPostProcessor attacker = fromNewAddress();
        for (int i = 0; i < 30; i++) {
            login(attacker, "nimeni" + i + "@scoala.ro", "gresita").andExpect(status().isUnauthorized());
        }

        login(attacker, "nimeni30@scoala.ro", "gresita").andExpect(status().isTooManyRequests())
                .andExpect(header().exists("Retry-After"));
        login(fromNewAddress(), "nimeni30@scoala.ro", "gresita").andExpect(status().isUnauthorized());

        // and every request counts, right or wrong: the 61st in a minute does not reach the sign-in at all
        for (int i = 31; i < 60; i++) {
            login(attacker, "nimeni" + i + "@scoala.ro", "gresita");
        }
        login(attacker, "nimeni@scoala.ro", "gresita").andExpect(status().isTooManyRequests())
                .andExpect(header().exists("Retry-After"))
                .andExpect(header().string("X-RateLimit-Limit", "60"))
                .andExpect(header().string("X-RateLimit-Remaining", "0"));
    }

    @Test
    void oneAccountIsClosedToGuessesFromAnyAddressAfterTen() throws Exception {
        String email = "tinta" + System.nanoTime() + "@scoala.ro";
        for (int i = 0; i < 10; i++) {
            login(fromNewAddress(), email, "gresita").andExpect(status().isUnauthorized());
        }

        login(fromNewAddress(), email, "gresita").andExpect(status().isTooManyRequests());
    }

    @Test
    void theSixthTwoFactorChangeInFifteenMinutesIsRefusedWith429() throws Exception {
        RequestPostProcessor thief = user("sesiune-furata." + System.nanoTime() + "@scoala.ro")
                .authorities(new org.springframework.security.core.authority.SimpleGrantedAuthority("ROLE_STUDENT"),
                        new org.springframework.security.core.authority.SimpleGrantedAuthority("STATUS_ACTIVE"));
        for (int i = 0; i < 5; i++) {
            int status = mockMvc.perform(post("/api/me/2fa/disable").with(thief).with(csrf()).with(fromNewAddress())
                            .contentType(MediaType.APPLICATION_JSON).content("{\"code\":\"000000\"}"))
                    .andReturn().getResponse().getStatus();
            assertThat(status).isNotEqualTo(429); // the request itself runs (and fails on the code or the account)
        }

        // keyed by the account, so a new address does not help
        mockMvc.perform(post("/api/me/2fa/disable").with(thief).with(csrf()).with(fromNewAddress())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"code\":\"000000\"}"))
                .andExpect(status().isTooManyRequests())
                .andExpect(header().exists("Retry-After"));
    }

    @Test
    void endpointsWithoutARuleAreNeverLimited() throws Exception {
        RequestPostProcessor client = fromNewAddress();

        for (int i = 0; i < 12; i++) {
            mockMvc.perform(post("/api/auth/logout").with(client).with(csrf())).andExpect(status().isNoContent());
        }
    }
}
