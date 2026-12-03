package ro.mathlms.calendar;

/** Calendar subscription API responses. The raw token is returned only when a new link is issued. */
public final class CalendarDtos {
    private CalendarDtos() {
    }

    public record SubscriptionStatus(boolean active) {
    }

    public record SubscriptionLink(String feedUrl) {
    }
}
