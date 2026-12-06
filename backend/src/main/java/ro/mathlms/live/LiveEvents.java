package ro.mathlms.live;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.listener.PatternTopic;
import org.springframework.data.redis.listener.RedisMessageListenerContainer;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * 7.1: the live session's events. Every change is published on the Redis channel {@code live-events:{sessionId}};
 * every backend instance listens and passes it on to the event streams (SSE) it holds, so the projector and the phones
 * may be served by different instances. The events only say what changed (a phase, a count) - never a question's
 * answer: the clients read their own state, each with what their role may see. A comment every 20 s keeps proxies from
 * closing a quiet stream.
 */
@Component
public class LiveEvents {

    private static final Logger log = LoggerFactory.getLogger(LiveEvents.class);
    static final String CHANNEL = "live-events:";

    /** One open stream: the teacher's projector, or a student's phone. */
    private record Sink(SseEmitter emitter, boolean teacher) {
    }

    private final Map<Long, List<Sink>> sinks = new ConcurrentHashMap<>();
    private final StringRedisTemplate redis;
    private final ObjectMapper objectMapper;

    public LiveEvents(StringRedisTemplate redis, ObjectMapper objectMapper) {
        this.redis = redis;
        this.objectMapper = objectMapper;
    }

    /** A new stream for this session; it stays open until the client leaves (no server timeout). */
    public SseEmitter open(Long sessionId, boolean teacher) {
        SseEmitter emitter = new SseEmitter(0L);
        Sink sink = new Sink(emitter, teacher);
        sinks.compute(sessionId, (id, list) -> {
            if (list == null) list = new CopyOnWriteArrayList<>();
            list.add(sink);
            return list;
        });
        Runnable remove = () -> removeSink(sessionId, sink);
        emitter.onCompletion(remove);
        emitter.onTimeout(remove);
        emitter.onError(e -> remove.run());
        try {
            emitter.send(SseEmitter.event().name("hello").data("{}"));
        } catch (IOException | IllegalStateException e) {
            remove.run();
        }
        return emitter;
    }

    /** Publishes an event for every instance. {@code teacherOnly}: the phones never get it. */
    public void publish(Long sessionId, String type, Map<String, Object> data, boolean teacherOnly) {
        String message = objectMapper.writeValueAsString(Map.of("type", type, "data", data, "teacherOnly", teacherOnly));
        try {
            redis.convertAndSend(CHANNEL + sessionId, message);
        } catch (RuntimeException e) {
            // Redis down: this instance's streams still hear it; clients poll their state on reconnect anyway
            log.warn("Live event not published through Redis ({}); delivering locally", e.getMessage());
            deliver(sessionId, message);
        }
    }

    /** A message from the channel: to this instance's streams of the session. */
    void deliver(Long sessionId, String message) {
        List<Sink> list = sinks.get(sessionId);
        if (list == null || list.isEmpty()) {
            return;
        }
        JsonNode node = objectMapper.readTree(message);
        String type = node.get("type").asString();
        boolean teacherOnly = node.get("teacherOnly").asBoolean();
        String data = node.get("data").toString();
        for (Sink sink : list) {
            if (teacherOnly && !sink.teacher()) {
                continue;
            }
            try {
                sink.emitter().send(SseEmitter.event().name(type).data(data));
            } catch (IOException | IllegalStateException e) {
                removeSink(sessionId, sink);
            }
        }
        if ("ended".equals(type)) {
            list.forEach(s -> s.emitter().complete());
            sinks.remove(sessionId);
        }
    }

    /** Drops one stream, and the session's entry with its last one, so ended sessions do not pile up in the map. */
    private void removeSink(Long sessionId, Sink sink) {
        sinks.computeIfPresent(sessionId, (id, list) -> {
            list.remove(sink);
            return list.isEmpty() ? null : list;
        });
    }

    /** How many sessions have a stream open on this instance (for tests). */
    int sessionsWithStreams() {
        return sinks.size();
    }

    @Scheduled(fixedDelay = 20_000)
    void heartbeat() {
        sinks.forEach((sessionId, list) -> {
            for (Sink sink : list) {
                try {
                    sink.emitter().send(SseEmitter.event().comment("ping"));
                } catch (IOException | IllegalStateException e) {
                    removeSink(sessionId, sink);
                }
            }
        });
    }

    @Configuration
    static class LiveEventsConfig {

        @Bean
        RedisMessageListenerContainer liveEventsListener(RedisConnectionFactory connectionFactory, LiveEvents events) {
            RedisMessageListenerContainer container = new RedisMessageListenerContainer();
            container.setConnectionFactory(connectionFactory);
            container.addMessageListener((message, pattern) -> {
                String channel = new String(message.getChannel(), StandardCharsets.UTF_8);
                try {
                    Long sessionId = Long.valueOf(channel.substring(CHANNEL.length()));
                    events.deliver(sessionId, new String(message.getBody(), StandardCharsets.UTF_8));
                } catch (RuntimeException e) {
                    log.warn("Live event on {} not delivered: {}", channel, e.getMessage());
                }
            }, new PatternTopic(CHANNEL + "*"));
            return container;
        }
    }
}
