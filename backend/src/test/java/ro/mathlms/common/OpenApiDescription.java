package ro.mathlms.common;

import org.springframework.core.annotation.AnnotatedElementUtils;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.csrf.CsrfFilter;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.ValueConstants;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;
import org.springframework.web.servlet.mvc.method.annotation.ResponseBodyEmitter;
import ro.mathlms.auth.JwtCookieSuccessHandler;

import java.lang.reflect.Parameter;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The API as an OpenAPI 3.1 document, read from the running app: what each address takes and answers, whether a write
 * needs the CSRF header (asked of the real filter) and who may call it (endpoint-permissions.txt, which
 * EndpointPermissionsTest keeps true). The server itself never serves it. Not in it, because Java does not say: which
 * answered fields can be null, and which refusals each address has.
 */
class OpenApiDescription {

    private static final Path PERMISSIONS = Path.of("src/test/resources/endpoint-permissions.txt");
    private static final Pattern VARIABLE = Pattern.compile("\\{([^}]+)}");
    private static final Map<String, Object> FILE = ordered("type", "string", "format", "binary");

    private final ApiShapes shapes = new ApiShapes(true);
    private final Map<String, Object> paths = new TreeMap<>();
    private final Map<String, Integer> operationIds = new TreeMap<>();
    private final List<String> problems = new ArrayList<>();
    private final CsrfFilter csrf;

    OpenApiDescription(RequestMappingHandlerMapping mapping, SecurityFilterChain security) throws Exception {
        csrf = security.getFilters().stream().filter(CsrfFilter.class::isInstance).map(CsrfFilter.class::cast)
                .findFirst().orElseThrow();
        Map<String, String> callers = new TreeMap<>();
        for (String line : Files.readAllLines(PERMISSIONS)) {
            if (!line.isBlank() && !line.startsWith("#")) {
                callers.put(line.split("\\|")[0].strip(), line.split("\\|")[1].strip());
            }
        }
        // Sorted first: the order in which Spring found the controllers must not change the file.
        Map<String, HandlerMethod> endpoints = new TreeMap<>();
        Map<String, String> produces = new TreeMap<>();
        mapping.getHandlerMethods().forEach((info, handler) -> {
            for (String pattern : info.getPatternValues()) {
                for (RequestMethod method : info.getMethodsCondition().getMethods()) {
                    if (pattern.startsWith("/api/")) {
                        endpoints.put(pattern + " " + method, handler);
                        info.getProducesCondition().getProducibleMediaTypes()
                                .forEach(type -> produces.put(pattern + " " + method, type.toString()));
                    }
                }
            }
        });
        for (Map.Entry<String, HandlerMethod> endpoint : endpoints.entrySet()) {
            String[] at = endpoint.getKey().split(" ");
            String who = callers.get(endpoint.getKey());
            if (who == null) {
                problems.add("not in " + PERMISSIONS + ": " + endpoint.getKey());
                continue;
            }
            @SuppressWarnings("unchecked")
            Map<String, Object> operations = (Map<String, Object>) paths.computeIfAbsent(at[0], p -> new TreeMap<>());
            operations.put(at[1].toLowerCase(), operation(at[1], at[0], endpoint.getValue(), who, produces.get(endpoint.getKey())));
        }
    }

    Map<String, Object> head() {
        Map<String, Object> head = new LinkedHashMap<>();
        head.put("openapi", "3.1.0");
        head.put("info", ordered("title", "math-lms API", "version", "1"));
        head.put("servers", List.of(Map.of("url", "http://localhost:8080")));
        return head;
    }

    Map<String, Object> paths() {
        return paths;
    }

    Map<String, Object> securitySchemes() {
        Map<String, Object> schemes = new TreeMap<>();
        schemes.put("session", ordered("type", "apiKey", "in", "cookie", "name", JwtCookieSuccessHandler.COOKIE_NAME));
        schemes.put("csrf", ordered("type", "apiKey", "in", "header", "name", "X-XSRF-TOKEN"));
        return schemes;
    }

    Map<String, Object> schemas() {
        Map<String, Object> schemas = new TreeMap<>();
        shapes.types.forEach((name, definition) -> {
            Map<?, ?> type = (Map<?, ?>) definition;
            Map<String, Object> properties = new TreeMap<>();
            ((Map<?, ?>) type.get("fields")).forEach((field, shape) -> properties.put((String) field, schema(shape)));
            Map<String, Object> schema = ordered("type", "object", "properties", properties);
            if (type.get("required") != null) {
                schema.put("required", type.get("required"));
            }
            schemas.put(name, schema);
        });
        return schemas;
    }

    /** What would make the document wrong for a program that reads it. */
    List<String> problems() {
        return problems;
    }

    private Map<String, Object> operation(String method, String path, HandlerMethod handler, String who, String produces)
            throws Exception {
        List<Object> parameters = new ArrayList<>();
        Map<String, Object> form = new TreeMap<>();
        List<String> formRequired = new ArrayList<>();
        Map<String, Object> json = null;
        TreeSet<String> variables = new TreeSet<>();
        for (Matcher m = VARIABLE.matcher(path); m.find(); ) {
            variables.add(m.group(1));
        }
        for (Parameter p : handler.getMethod().getParameters()) {
            Object shape = isFile(p) ? null : known(p) ? shapes.type(p.getParameterizedType()) : null;
            PathVariable inPath = p.getAnnotation(PathVariable.class);
            RequestParam query = p.getAnnotation(RequestParam.class);
            RequestHeader header = p.getAnnotation(RequestHeader.class);
            RequestPart part = p.getAnnotation(RequestPart.class);
            RequestBody body = p.getAnnotation(RequestBody.class);
            if (inPath != null) {
                String name = named(inPath.value(), p);
                if (!variables.remove(name)) {
                    problems.add(method + " " + path + ": no {" + name + "} in the address");
                }
                parameters.add(parameter("path", name, true, shape));
            } else if (isFile(p)) {
                String name = named(part != null ? part.value() : query.value(), p);
                form.put(name, p.getType() == MultipartFile.class ? FILE : ordered("type", "array", "items", FILE));
                if (part != null ? part.required() : required(query.required(), query.defaultValue())) {
                    formRequired.add(name);
                }
            } else if (part != null) {
                form.put(named(part.value(), p), schema(shape));
                if (part.required()) {
                    formRequired.add(named(part.value(), p));
                }
            } else if (query != null) {
                parameters.add(parameter("query", named(query.value(), p), required(query.required(), query.defaultValue()), shape));
            } else if (header != null && !header.value().equalsIgnoreCase("User-Agent")) {
                parameters.add(parameter("header", named(header.value(), p), required(header.required(), header.defaultValue()), shape));
            } else if (body != null) {
                json = ordered("required", body.required(), "content", Map.of("application/json", Map.of("schema", schema(shape))));
            }
        }
        variables.forEach(v -> problems.add(method + " " + path + ": {" + v + "} is not described"));

        String feature = handler.getBeanType().getPackageName().substring("ro.mathlms.".length());
        Map<String, Object> operation = ordered("tags", List.of(feature), "operationId", operationId(handler));
        operation.put("description", who.equals("NOBODY") ? "Nobody may call it." : "May call it: " + who.replace(" ", ", ") + ".");
        operation.put("x-callers", List.of(who.split(" ")));
        if (!parameters.isEmpty()) {
            operation.put("parameters", parameters);
        }
        if (!form.isEmpty()) {
            Map<String, Object> schema = ordered("type", "object", "properties", form);
            if (!formRequired.isEmpty()) {
                schema.put("required", formRequired);
            }
            json = ordered("required", !formRequired.isEmpty(), "content", Map.of("multipart/form-data", Map.of("schema", schema)));
        }
        if (json != null) {
            operation.put("requestBody", json);
        }
        operation.put("responses", responses(handler, produces));
        Map<String, Object> needs = new TreeMap<>();
        if (!who.startsWith("ANYONE")) {
            needs.put("session", List.of());
        }
        if (needsCsrf(method, path)) {
            needs.put("csrf", List.of());
        }
        operation.put("security", needs.isEmpty() ? List.of() : List.of(needs));
        return operation;
    }

    private Map<String, Object> responses(HandlerMethod handler, String produces) {
        ResponseStatus status = AnnotatedElementUtils.findMergedAnnotation(handler.getMethod(), ResponseStatus.class);
        // A ResponseEntity picks its own status while it runs; the type only says that it went well.
        String code = status != null ? String.valueOf(status.code().value())
                : ResponseEntity.class.isAssignableFrom(handler.getMethod().getReturnType()) ? "2XX" : "200";
        Object shape = shapes.type(handler.getMethod().getGenericReturnType());
        Map<String, Object> good = ordered("description",
                status != null ? HttpStatus.valueOf(status.code().value()).getReasonPhrase() : "OK");
        if (ResponseBodyEmitter.class.isAssignableFrom(handler.getMethod().getReturnType())) {
            good.put("content", Map.of("text/event-stream", Map.of("schema", Map.of("type", "string"))));
        } else if (shape.equals("string:binary")) {
            good.put("content", Map.of("*/*", Map.of("schema", FILE)));
        } else if (!shape.equals("none")) {
            good.put("content", Map.of(produces != null ? produces : "application/json", Map.of("schema", schema(shape))));
        }
        Map<String, Object> responses = new LinkedHashMap<>();
        responses.put(code, good);
        responses.put("default", ordered("description", "Refused: a sentence for the screen, in Romanian, or nothing",
                "content", Map.of("text/plain", Map.of("schema", Map.of("type", "string")))));
        return responses;
    }

    /** The real filter's answer to the same request without a token. */
    private boolean needsCsrf(String method, String path) throws Exception {
        MockHttpServletResponse response = new MockHttpServletResponse();
        csrf.doFilter(new MockHttpServletRequest(method, VARIABLE.matcher(path).replaceAll("1")), response, (q, a) -> { });
        return response.getStatus() == HttpStatus.FORBIDDEN.value();
    }

    /** Controller and method; a number after it when the name is taken. */
    private String operationId(HandlerMethod handler) {
        String controller = handler.getBeanType().getSimpleName().replace("Controller", "");
        String id = Character.toLowerCase(controller.charAt(0)) + controller.substring(1) + "_" + handler.getMethod().getName();
        int used = operationIds.merge(id, 1, Integer::sum);
        return used == 1 ? id : id + used;
    }

    private static Map<String, Object> schema(Object shape) {
        if (shape instanceof List<?> list) {
            return ordered("type", "array", "items", schema(list.getFirst()));
        }
        if (shape instanceof Map<?, ?> map) {
            if (map.containsKey("ref")) {
                return Map.of("$ref", "#/components/schemas/" + map.get("ref"));
            }
            return map.containsKey("enum") ? ordered("type", "string", "enum", map.get("enum"))
                    : ordered("type", "object", "additionalProperties", schema(map.get("map")));
        }
        if (shape.equals("any")) {
            return Map.of();
        }
        String[] typeAndFormat = ((String) shape).split(":");
        return typeAndFormat.length == 1 ? Map.of("type", typeAndFormat[0])
                : ordered("type", typeAndFormat[0], "format", typeAndFormat[1]);
    }

    private static Map<String, Object> parameter(String in, String name, boolean required, Object shape) {
        return ordered("name", name, "in", in, "required", required, "schema", schema(shape));
    }

    private static boolean known(Parameter p) {
        return p.isAnnotationPresent(PathVariable.class) || p.isAnnotationPresent(RequestParam.class)
                || p.isAnnotationPresent(RequestHeader.class) || p.isAnnotationPresent(RequestPart.class)
                || p.isAnnotationPresent(RequestBody.class);
    }

    private static boolean isFile(Parameter p) {
        return p.getType() == MultipartFile.class
                || Collection.class.isAssignableFrom(p.getType()) && p.getParameterizedType().getTypeName().contains("MultipartFile");
    }

    private static boolean required(boolean required, String defaultValue) {
        return required && defaultValue.equals(ValueConstants.DEFAULT_NONE);
    }

    private static String named(String given, Parameter p) {
        return given.isEmpty() ? p.getName() : given;
    }

    /** In the order written here: Map.of has none, and the file must come out the same every time. */
    private static Map<String, Object> ordered(Object... keysAndValues) {
        Map<String, Object> map = new LinkedHashMap<>();
        for (int i = 0; i < keysAndValues.length; i += 2) {
            map.put((String) keysAndValues[i], keysAndValues[i + 1]);
        }
        return map;
    }
}
