package ro.mathlms.digest;

import java.time.LocalDate;

/** One teacher's Monday email in the outbox: whose, and which week. */
public record TeacherDigestPayload(Long teacherId, LocalDate weekStart) {
}
