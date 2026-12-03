package ro.mathlms.calendar;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;

/** A small RFC 5545 writer: UTF-8, UTC timed events, all-day dates, escaped text, folded lines and due alarms. */
final class IcsCalendarWriter {
    private static final DateTimeFormatter DATE = DateTimeFormatter.BASIC_ISO_DATE;
    private static final DateTimeFormatter UTC = DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss'Z'")
            .withZone(ZoneOffset.UTC);

    private IcsCalendarWriter() {
    }

    static String write(String calendarName, Instant generatedAt, Collection<CalendarEventDto> events) {
        List<String> lines = new ArrayList<>();
        lines.add("BEGIN:VCALENDAR");
        lines.add("VERSION:2.0");
        lines.add("PRODID:-//Math LMS//Calendar 1.0//RO");
        lines.add("CALSCALE:GREGORIAN");
        lines.add("METHOD:PUBLISH");
        lines.add("X-WR-CALNAME:" + escape(calendarName));
        lines.add("X-WR-TIMEZONE:Europe/Bucharest");
        for (CalendarEventDto event : events) {
            lines.add("BEGIN:VEVENT");
            lines.add("UID:" + event.id() + "@math-lms");
            lines.add("DTSTAMP:" + UTC.format(generatedAt));
            if (event.allDayDate() != null) {
                lines.add("DTSTART;VALUE=DATE:" + DATE.format(event.allDayDate()));
                lines.add("DTEND;VALUE=DATE:" + DATE.format(event.allDayDate().plusDays(1)));
            } else {
                lines.add("DTSTART:" + UTC.format(event.startsAt()));
                lines.add("DURATION:PT30M");
            }
            if (event.type().equals("ASSIGNMENT_DUE")) {
                lines.add("BEGIN:VALARM");
                lines.add("TRIGGER:-PT24H");
                lines.add("ACTION:DISPLAY");
                lines.add("DESCRIPTION:" + escape("Tema expiră mâine: " + event.title()));
                lines.add("END:VALARM");
            }
            lines.add("SUMMARY:" + escape(event.title()));
            if (event.description() != null && !event.description().isBlank()) {
                lines.add("DESCRIPTION:" + escape(event.description()));
            }
            if (event.url() != null && !event.url().isBlank()) {
                lines.add("URL:" + escape(event.url()));
            }
            lines.add("END:VEVENT");
        }
        lines.add("END:VCALENDAR");
        return String.join("\r\n", lines.stream().flatMap(line -> fold(line).stream()).toList()) + "\r\n";
    }

    static String escape(String text) {
        return text.replace("\\", "\\\\").replace("\r\n", "\\n").replace("\n", "\\n")
                .replace("\r", "\\n").replace(",", "\\,").replace(";", "\\;");
    }

    /** RFC 5545 limits content lines to 75 octets; a continuation space counts as one octet. */
    static List<String> fold(String line) {
        List<String> result = new ArrayList<>();
        StringBuilder part = new StringBuilder();
        int octets = 0;
        for (int i = 0; i < line.length();) {
            int cp = line.codePointAt(i);
            String chars = new String(Character.toChars(cp));
            int bytes = chars.getBytes(StandardCharsets.UTF_8).length;
            if (octets + bytes > 75) {
                result.add(part.toString());
                part.setLength(0);
                part.append(' ');
                octets = 1;
            }
            part.append(chars);
            octets += bytes;
            i += Character.charCount(cp);
        }
        result.add(part.toString());
        return result;
    }
}
