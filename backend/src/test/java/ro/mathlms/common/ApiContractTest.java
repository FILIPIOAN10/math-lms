package ro.mathlms.common;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpEntity;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;
import ro.mathlms.TestcontainersConfiguration;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.lang.reflect.Parameter;
import java.lang.reflect.ParameterizedType;
import java.lang.reflect.RecordComponent;
import java.lang.reflect.Type;
import java.lang.reflect.WildcardType;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collection;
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
    private static final ObjectMapper JSON = new ObjectMapper();

    @Autowired
    @Qualifier("requestMappingHandlerMapping")
    private RequestMappingHandlerMapping mapping;

    private final Map<String, Object> types = new TreeMap<>();
    private final Map<String, Class<?>> named = new TreeMap<>();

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
        String actual = "{\n\"endpoints\": {\n" + lines(endpoints) + "\n},\n\"types\": {\n" + lines(types) + "\n}\n}\n";

        if (Boolean.getBoolean("contract.update")) {
            Files.writeString(FILE, actual);
        }
        List<String> written = Files.exists(FILE) ? Files.readAllLines(FILE) : List.of();
        List<String> now = actual.lines().toList();
        assertThat(now.stream().filter(l -> !written.contains(l)).toList())
                .as("changed since " + FILE + " was written; write it again with -Dcontract.update=true").isEmpty();
        assertThat(written.stream().filter(l -> !now.contains(l)).toList())
                .as("no longer in the API; write " + FILE + " again with -Dcontract.update=true").isEmpty();
    }

    private Map<String, Object> endpoint(HandlerMethod handler) {
        Map<String, Object> endpoint = new LinkedHashMap<>();
        endpoint.put("returns", type(handler.getMethod().getGenericReturnType()));
        List<String> query = new ArrayList<>();
        for (Parameter parameter : handler.getMethod().getParameters()) {
            if (parameter.isAnnotationPresent(RequestBody.class)) {
                endpoint.put("body", type(parameter.getParameterizedType()));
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

    /** "string", "number", "boolean", "any", "none", [item], {"map": value}, {"enum": [...]} or {"ref": name}. */
    private Object type(Type type) {
        if (type instanceof WildcardType wildcard) {
            return type(wildcard.getUpperBounds()[0]);
        }
        if (type instanceof ParameterizedType generic) {
            Class<?> raw = (Class<?>) generic.getRawType();
            Type[] arguments = generic.getActualTypeArguments();
            if (HttpEntity.class.isAssignableFrom(raw) || raw == java.util.Optional.class) {
                return type(arguments[0]);
            }
            if (Collection.class.isAssignableFrom(raw)) {
                return List.of(type(arguments[0]));
            }
            if (Map.class.isAssignableFrom(raw)) {
                return Map.of("map", type(arguments[1]));
            }
            throw new IllegalStateException("A generic type this test does not know: " + type);
        }
        Class<?> c = (Class<?>) type;
        if (c == void.class || c == Void.class) {
            return "none";
        }
        if (c == boolean.class || c == Boolean.class) {
            return "boolean";
        }
        if (c.isPrimitive() || Number.class.isAssignableFrom(c)) {
            return "number";
        }
        if (c.isEnum()) {
            return Map.of("enum", java.util.Arrays.stream(c.getEnumConstants()).map(e -> ((Enum<?>) e).name()).sorted().toList());
        }
        if (c.isArray()) {
            return c == byte[].class ? "any" : List.of(type(c.getComponentType()));
        }
        if (c.getName().startsWith("ro.mathlms.")) {
            return Map.of("ref", define(c));
        }
        return CharSequence.class.isAssignableFrom(c) || c.getName().startsWith("java.time.") || c == java.util.UUID.class
                ? "string" : "any"; // files, streams of events, wildcards
    }

    private String define(Class<?> c) {
        String name = c.getName().substring(c.getName().lastIndexOf('.') + 1).replace('$', '.');
        Class<?> same = named.putIfAbsent(name, c);
        if (same != null && same != c) {
            name = c.getName().substring("ro.mathlms.".length()).replace('$', '.');
            same = named.putIfAbsent(name, c);
        }
        if (same != null) {
            return name;
        }
        Map<String, Object> fields = new TreeMap<>();
        List<String> required = new ArrayList<>();
        if (c.isRecord()) {
            for (RecordComponent component : c.getRecordComponents()) {
                String field = component.getName();
                try {
                    JsonProperty renamed = c.getDeclaredField(field).getAnnotation(JsonProperty.class);
                    field = renamed != null && !renamed.value().isEmpty() ? renamed.value() : field;
                    var declared = c.getDeclaredField(component.getName());
                    if (declared.isAnnotationPresent(NotNull.class) || declared.isAnnotationPresent(NotBlank.class)
                            || declared.isAnnotationPresent(NotEmpty.class)) {
                        required.add(field);
                    }
                } catch (NoSuchFieldException e) {
                    throw new IllegalStateException(e);
                }
                fields.put(field, type(component.getGenericType()));
            }
        }
        for (Method method : c.getMethods()) { // getters, which Jackson also writes for a record
            String property = method.getParameterCount() > 0 || Modifier.isStatic(method.getModifiers())
                    || method.getDeclaringClass() == Object.class ? null : property(method);
            if (property != null) {
                fields.putIfAbsent(property, type(method.getGenericReturnType()));
            }
        }
        Map<String, Object> definition = new LinkedHashMap<>();
        definition.put("fields", fields);
        if (!required.isEmpty()) {
            definition.put("required", required);
        }
        types.put(name, definition);
        return name;
    }

    private static String property(Method method) {
        String name = method.getName();
        int prefix = name.startsWith("get") ? 3 : name.startsWith("is") && method.getReturnType() == boolean.class ? 2 : 0;
        return prefix == 0 || name.length() == prefix || !Character.isUpperCase(name.charAt(prefix)) ? null
                : Character.toLowerCase(name.charAt(prefix)) + name.substring(prefix + 1);
    }

    private static String lines(Map<String, Object> entries) {
        return entries.entrySet().stream()
                .map(e -> JSON.writeValueAsString(e.getKey()) + ": " + JSON.writeValueAsString(e.getValue()))
                .collect(Collectors.joining(",\n"));
    }
}
