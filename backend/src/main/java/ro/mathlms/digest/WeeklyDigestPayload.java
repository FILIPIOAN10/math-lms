package ro.mathlms.digest;

import java.time.LocalDate;

/** One weekly-summary email in the outbox: whose week, which week, to whom. */
public record WeeklyDigestPayload(Long studentId, LocalDate weekStart, Audience audience) {
    public enum Audience { STUDENT, PARENT }
}
