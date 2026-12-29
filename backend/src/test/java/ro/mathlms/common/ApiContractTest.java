package ro.mathlms.common;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;
import ro.mathlms.TestcontainersConfiguration;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.lang.reflect.Parameter;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * What every endpoint takes and answers, written down in frontend/src/test/api-contract.json, where the frontend's
 * apiContract.test.ts compares it with the TypeScript types. A field renamed here fails this test until the file is
 * written again ({@code ./mvnw test -Dtest=ApiContractTest -Dcontract.update=true}), and then the frontend's until
 * its types follow.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class ApiContractTest {

    private static final Path FILE = Path.of("..", "frontend", "src", "test", "api-contract.json");
    private static final Path OPEN_API = Path.of("..", "docs", "api", "openapi.json");
    private static final ObjectMapper JSON = new ObjectMapper();

    @Autowired
    @Qualifier("requestMappingHandlerMapping")
    private RequestMappingHandlerMapping mapping;

    @Autowired
    private SecurityFilterChain securityFilterChain;

    private final ApiShapes shapes = new ApiShapes(false);

    @Test
    void theFileTheFrontendIsCheckedAgainstIsUpToDate() throws IOException {
        Map<String, Object> endpoints = new TreeMap<>();
        mapping.getHandlerMethods().forEach((info, handler) -> {
            for (String pattern : info.getPatternValues()) {
                for (RequestMethod method : info.getMethodsCondition().getMethods()) {
                    if (pattern.startsWith("/api/")) {
                        endpoints.put(method + " " + pattern, endpoint(handler));
                    }
                }
            }
        });
        assertThat(endpoints).hasSizeGreaterThan(350);
        String actual = "{\n\"endpoints\": {\n" + lines(endpoints) + "\n},\n\"types\": {\n" + lines(shapes.types) + "\n}\n}\n";

        assertUpToDate(FILE, actual);
    }

    /** The same endpoints for the world outside this repository: docs/api/openapi.json, with who may call each one. */
    @Test
    void theOpenApiDescriptionIsUpToDate() throws Exception {
        OpenApiDescription description = new OpenApiDescription(mapping, securityFilterChain);
        assertThat(description.problems()).isEmpty();
        assertUpToDate(OPEN_API, "{\n" + description.head().entrySet().stream()
                .map(e -> JSON.writeValueAsString(e.getKey()) + ": " + JSON.writeValueAsString(e.getValue()) + ",\n")
                .collect(Collectors.joining())
                + "\"paths\": {\n" + lines(description.paths()) + "\n},\n\"components\": {\n\"securitySchemes\": "
                + JSON.writeValueAsString(description.securitySchemes()) + ",\n\"schemas\": {\n" + lines(description.schemas())
                + "\n}\n}\n}\n");
    }

    private static void assertUpToDate(Path file, String actual) throws IOException {
        if (Boolean.getBoolean("contract.update")) {
            Files.createDirectories(file.getParent());
            Files.writeString(file, actual);
        }
        List<String> written = Files.exists(file) ? Files.readAllLines(file) : List.of();
        List<String> now = actual.lines().toList();
        assertThat(now.stream().filter(l -> !written.contains(l)).toList())
                .as("changed since " + file + " was written; write it again with -Dcontract.update=true").isEmpty();
        assertThat(written.stream().filter(l -> !now.contains(l)).toList())
                .as("no longer in the API; write " + file + " again with -Dcontract.update=true").isEmpty();
    }

    private Map<String, Object> endpoint(HandlerMethod handler) {
        Map<String, Object> endpoint = new LinkedHashMap<>();
        endpoint.put("returns", shapes.type(handler.getMethod().getGenericReturnType()));
        List<String> query = new ArrayList<>();
        for (Parameter parameter : handler.getMethod().getParameters()) {
            if (parameter.isAnnotationPresent(RequestBody.class)) {
                endpoint.put("body", shapes.type(parameter.getParameterizedType()));
            }
            RequestParam param = parameter.getAnnotation(RequestParam.class);
            if (param != null) {
                query.add(param.value().isEmpty() ? parameter.getName() : param.value());
            }
        }
        if (!query.isEmpty()) {
            endpoint.put("query", query);
        }
        return endpoint;
    }

    private static String lines(Map<String, Object> entries) {
        return entries.entrySet().stream()
                .map(e -> JSON.writeValueAsString(e.getKey()) + ": " + JSON.writeValueAsString(e.getValue()))
                .collect(Collectors.joining(",\n"));
    }
}
