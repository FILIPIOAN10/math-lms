package ro.mathlms.calendar;

import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class IcsCalendarWriterTest {

    @Test
    void escapesTextFoldsByUtf8OctetsAndWritesStableAllDayEvents() {
        CalendarEventDto event = new CalendarEventDto("assignment-42-due", "Temă: ecuații, cap. 3; ex. 1\\2",
                "șir foarte lung ".repeat(12), "ASSIGNMENT_DUE", null, LocalDate.of(2026, 12, 3), "/quizzes", null);

        String first = IcsCalendarWriter.write("Math LMS", Instant.parse("2026-12-01T10:00:00Z"), List.of(event));
        String second = IcsCalendarWriter.write("Math LMS", Instant.parse("2026-12-02T10:00:00Z"), List.of(event));

        assertThat(first).contains("SUMMARY:Temă: ecuații\\, cap. 3\\; ex. 1\\\\2")
                .contains("UID:assignment-42-due@math-lms")
                .contains("DTSTART;VALUE=DATE:20261203")
                .contains("DTEND;VALUE=DATE:20261204")
                .contains("BEGIN:VALARM")
                .contains("\r\n");
        assertThat(first.lines().filter(line -> !line.isEmpty()).allMatch(line -> line.getBytes(StandardCharsets.UTF_8).length <= 75)).isTrue();
        assertThat(second).contains("UID:assignment-42-due@math-lms");
    }
}
