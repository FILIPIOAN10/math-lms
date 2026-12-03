package ro.mathlms.calendar;

import java.time.Instant;
import java.time.LocalDate;

/** A calendar item. Exactly one of {@code startsAt} and {@code allDayDate} is set. */
public record CalendarEventDto(String id, String title, String description, String type,
                               Instant startsAt, LocalDate allDayDate, String url, String className) {
    public LocalDate date() {
        return allDayDate != null ? allDayDate
                : startsAt.atZone(CalendarService.ZONE).toLocalDate();
    }
}
