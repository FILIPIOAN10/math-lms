package ro.mathlms.live;

import org.junit.jupiter.api.Test;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import tools.jackson.databind.ObjectMapper;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

/** The in-memory list of open live streams: a session whose last stream is gone leaves no entry behind. */
class LiveEventsTest {

    private final LiveEvents events = new LiveEvents(mock(StringRedisTemplate.class), mock(ObjectMapper.class));

    @Test
    void aSessionWhoseLastStreamClosedIsDroppedFromTheMap() {
        SseEmitter first = events.open(7L, true);
        SseEmitter second = events.open(7L, false);
        assertThat(events.sessionsWithStreams()).isEqualTo(1);

        first.complete();
        events.heartbeat(); // a closed stream fails the ping and is dropped
        assertThat(events.sessionsWithStreams()).isEqualTo(1);

        second.complete();
        events.heartbeat();
        assertThat(events.sessionsWithStreams()).isZero();
    }
}
