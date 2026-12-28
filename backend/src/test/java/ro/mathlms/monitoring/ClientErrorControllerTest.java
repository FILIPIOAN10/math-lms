package ro.mathlms.monitoring;

import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.TestingAuthenticationToken;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@ExtendWith(OutputCaptureExtension.class)
class ClientErrorControllerTest {

    private final SimpleMeterRegistry registry = new SimpleMeterRegistry();
    private final MockMvc mvc = MockMvcBuilders.standaloneSetup(new ClientErrorController(registry)).build();

    private double count(String kind) {
        return registry.get("client_errors").tag("kind", kind).counter().count();
    }

    @Test
    void anErrorIsCountedAndLoggedWithItsPageAndRoleButNotThePerson(CapturedOutput output) throws Exception {
        assertThat(count("render")).as("there from the start, for the alert").isZero();

        mvc.perform(post("/api/public/client-errors").contentType(MediaType.APPLICATION_JSON)
                        .principal(new TestingAuthenticationToken("ana@scoala.ro", null, "STATUS_ACTIVE", "ROLE_STUDENT"))
                        .header("User-Agent", "Phone browser")
                        .content("""
                                {"kind": "RENDER", "page": "/quizzes/7/take", "message": "x is undefined for ana@scoala.ro",
                                 "stack": "Error: x\\n  at Take (/assets/Take-a1.js:1:20)"}"""))
                .andExpect(status().isNoContent());

        assertThat(count("render")).isEqualTo(1);
        assertThat(count("error")).isZero();
        assertThat(output).contains("Browser error RENDER on /quizzes/7/take as STUDENT: x is undefined for *** "
                        + "[Phone browser] Error: x | at Take (/assets/Take-a1.js:1:20)")
                .doesNotContain("ana@scoala.ro");
    }

    @Test
    void whatIsNotAReportIsRefusedAndNotCounted() throws Exception {
        for (String body : new String[] {"{}", "{\"kind\": \"OTHER\", \"page\": \"/\", \"message\": \"m\"}",
                "{\"kind\": \"ERROR\", \"page\": \"/\", \"message\": \"" + "m".repeat(501) + "\"}"}) {
            mvc.perform(post("/api/public/client-errors").contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().isBadRequest());
        }
        assertThat(count("error")).isZero();
    }

    @Test
    void codesFromLinksAndForgedLinesDoNotReachTheLog() {
        assertThat(ClientErrorController.clean("at https://x.ro/verify-email?token=abc.def:1:2)")).isEqualTo("at https://x.ro/verify-email:1:2)");
        assertThat(ClientErrorController.clean("https://x.ro/acord-parinte#cod=SECRET-1 broke")).isEqualTo("https://x.ro/acord-parinte broke");
        assertThat(ClientErrorController.clean("/p/Xy_9-kQ/B")).isEqualTo("/p/***/B");
        assertThat(ClientErrorController.clean("a\r\n2026-12-28 WARN forged\u001b[31m")).isEqualTo("a | 2026-12-28 WARN forged [31m");
        assertThat(ClientErrorController.clean("a ? b : c")).as("code, not an address").isEqualTo("a ? b : c");
        assertThat(ClientErrorController.clean(null)).isEmpty();
    }
}
