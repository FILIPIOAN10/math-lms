package ro.mathlms.common;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpEntity;

import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.lang.reflect.ParameterizedType;
import java.lang.reflect.RecordComponent;
import java.lang.reflect.Type;
import java.lang.reflect.WildcardType;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.TreeMap;
import java.util.UUID;

/** The JSON shape of the Java types the API takes and answers; the app's own ones are collected in {@link #types}. */
class ApiShapes {

    /** Name to {"fields": {name: shape}, "required": [name]}. */
    final Map<String, Object> types = new TreeMap<>();
    private final Map<String, Class<?>> named = new TreeMap<>();
    private final boolean formats;

    ApiShapes(boolean formats) {
        this.formats = formats;
    }

    /**
     * "string", "number", "boolean", "any", "none", [item], {"map": value}, {"enum": [...]} or {"ref": name}; with
     * formats also "integer:int64", "string:date" and the like.
     */
    Object type(Type type) {
        if (type instanceof WildcardType wildcard) {
            return type(wildcard.getUpperBounds()[0]);
        }
        if (type instanceof ParameterizedType generic) {
            Class<?> raw = (Class<?>) generic.getRawType();
            Type[] arguments = generic.getActualTypeArguments();
            if (HttpEntity.class.isAssignableFrom(raw) || raw == Optional.class) {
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
            return formats ? number(c) : "number";
        }
        if (c.isEnum()) {
            return Map.of("enum", Arrays.stream(c.getEnumConstants()).map(e -> ((Enum<?>) e).name()).sorted().toList());
        }
        if (c == byte[].class || Resource.class.isAssignableFrom(c)) {
            return formats ? "string:binary" : "any";
        }
        if (c.isArray()) {
            return List.of(type(c.getComponentType()));
        }
        if (c.getName().startsWith("ro.mathlms.")) {
            return Map.of("ref", define(c));
        }
        if (c == LocalDate.class || c == Instant.class || c == UUID.class) {
            return !formats ? "string" : c == LocalDate.class ? "string:date" : c == Instant.class ? "string:date-time" : "string:uuid";
        }
        return CharSequence.class.isAssignableFrom(c) || c.getName().startsWith("java.time.") ? "string" : "any"; // streams of events, wildcards
    }

    private static String number(Class<?> c) {
        return c == int.class || c == Integer.class ? "integer:int32" : c == long.class || c == Long.class ? "integer:int64" : "number";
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
}
