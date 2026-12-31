package ro.mathlms.quiz;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import ro.mathlms.quiz.PhotoInk.Line;

import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** The limits of what a teacher may write on a photo. */
class PhotoInkTest {

    private static final String RED = "#dc2626";

    private static Line line(String color, double size, List<List<Double>> points) {
        return new Line(color, size, points);
    }

    private static Line red(Double... point) {
        return line(RED, 0.004, List.of(Arrays.asList(point)));
    }

    @Test
    void theLinesComeBackAsTheyWereWritten() {
        List<Line> lines = List.of(red(0.0, 1.0, 0.5), line("#15803d", 0.1, List.of(List.of(0.25, 0.5, 0.0), List.of(0.3, 0.5, 1.0))));

        assertThat(PhotoInk.fromJson(PhotoInk.toJson(lines))).isEqualTo(lines);
    }

    @Test
    void noLinesMeansNothingIsKept() {
        assertThat(PhotoInk.toJson(List.of())).isNull();
        assertThat(PhotoInk.toJson(null)).isNull();
        assertThat(PhotoInk.fromJson(null)).isEmpty();
    }

    @Test
    void atMostThreeHundredLines() {
        assertThat(PhotoInk.toJson(Collections.nCopies(300, red(0.5, 0.5, 0.5)))).isNotNull();
        assertThatThrownBy(() -> PhotoInk.toJson(Collections.nCopies(301, red(0.5, 0.5, 0.5))))
                .isInstanceOf(InvalidQuizException.class).hasMessageContaining("300");
    }

    @Test
    void atMost150Kilobytes() {
        Line endless = line(RED, 0.004, Collections.nCopies(12_000, List.of(0.1234, 0.1234, 0.5))); // 18 bytes a point
        assertThatThrownBy(() -> PhotoInk.toJson(List.of(endless)))
                .isInstanceOf(InvalidQuizException.class).hasMessageContaining("prea mult");
    }

    static Stream<Line> whatThePageNeverSends() {
        return Stream.of(
                null,
                line("red", 0.004, List.of(List.of(0.5, 0.5, 0.5))),
                line(null, 0.004, List.of(List.of(0.5, 0.5, 0.5))),
                line(RED, 0, List.of(List.of(0.5, 0.5, 0.5))),
                line(RED, 0.11, List.of(List.of(0.5, 0.5, 0.5))),
                line(RED, Double.NaN, List.of(List.of(0.5, 0.5, 0.5))),
                line(RED, 0.004, null),
                line(RED, 0.004, List.of()),
                red(1.01, 0.5, 0.5),
                red(0.5, -0.01, 0.5),
                red(0.5, 0.5, Double.NaN),
                red(0.5, null, 0.5),
                red(0.5, 0.5));
    }

    @ParameterizedTest
    @MethodSource("whatThePageNeverSends")
    void anythingElseIsRefused(Line line) {
        assertThatThrownBy(() -> PhotoInk.toJson(Collections.singletonList(line))).isInstanceOf(InvalidQuizException.class);
    }
}
