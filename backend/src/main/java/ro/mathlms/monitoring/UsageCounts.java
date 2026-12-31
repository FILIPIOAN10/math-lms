package ro.mathlms.monitoring;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.monitoring.UsageDtos.PageUsageDto;
import ro.mathlms.monitoring.UsageDtos.UsageSummaryDto;
import ro.mathlms.monitoring.UsageEvent.Name;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/** The numbers in {@code usage_daily} (V130): one row per day, role, kind of event and page, never per person. */
@Component
public class UsageCounts {

    private static final ZoneId ZONE = ZoneId.of("Europe/Bucharest");
    private static final int MAX_PAGE = 120;

    private static final Pattern QUERY = Pattern.compile("[?#].*", Pattern.DOTALL);
    /**
     * A part of an address that is not one of the app's own words (lower-case letters and dashes): an id, or the code of
     * a printed sheet, which must not be kept.
     */
    private static final Pattern ID = Pattern.compile("/(?![a-z-]+(?:/|$))[^/]+");
    /** The code of a printed sheet and its letter, even when it happens to look like a word. */
    private static final Pattern PAPER = Pattern.compile("^/p/.*", Pattern.DOTALL);

    private final NamedParameterJdbcTemplate jdbc;
    private final Clock clock;

    public UsageCounts(NamedParameterJdbcTemplate jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    @Transactional
    public void add(String role, List<UsageEvent> events) {
        LocalDate today = LocalDate.now(clock.withZone(ZONE));
        // Sorted: two requests that count the same pages take the rows in the same order, so neither waits for the other.
        MapSqlParameterSource[] rows = events.stream()
                .map(e -> Map.entry(e.name().name(), page(e.page())))
                .sorted(Map.Entry.<String, String>comparingByKey().thenComparing(Map.Entry.comparingByValue()))
                .map(e -> new MapSqlParameterSource("day", today).addValue("role", role)
                        .addValue("name", e.getKey()).addValue("page", e.getValue()))
                .toArray(MapSqlParameterSource[]::new);
        jdbc.batchUpdate("""
                INSERT INTO usage_daily (day, role, name, page, count) VALUES (:day, :role, :name, :page, 1)
                ON CONFLICT (day, role, name, page) DO UPDATE SET count = usage_daily.count + 1""", rows);
    }

    /** The last {@code days} days, today included. */
    @Transactional(readOnly = true)
    public UsageSummaryDto summary(int days) {
        var since = new MapSqlParameterSource("since", LocalDate.now(clock.withZone(ZONE)).minusDays(days - 1L));
        List<PageUsageDto> pages = jdbc.query("""
                SELECT page, role, sum(count) AS total FROM usage_daily
                 WHERE day >= :since AND name = 'PAGE_VIEW'
                 GROUP BY page, role ORDER BY total DESC, page, role""", since,
                (rs, row) -> new PageUsageDto(rs.getString("page"), rs.getString("role"), rs.getLong("total")));
        Map<Name, Long> totals = new EnumMap<>(Name.class);
        jdbc.query("SELECT name, sum(count) AS total FROM usage_daily WHERE day >= :since GROUP BY name", since,
                rs -> {
                    totals.put(Name.valueOf(rs.getString("name")), rs.getLong("total"));
                });
        return new UsageSummaryDto(days, pages, totals.getOrDefault(Name.TEST_STARTED, 0L),
                totals.getOrDefault(Name.TEST_SUBMITTED, 0L), totals.getOrDefault(Name.TEST_LEFT, 0L),
                totals.getOrDefault(Name.PHOTO_REJECTED, 0L), totals.getOrDefault(Name.TOUR_SKIPPED, 0L),
                totals.getOrDefault(Name.TUTOR_OPENED, 0L), totals.getOrDefault(Name.LESSON_CHECK, 0L));
    }

    /** The address without its query and with {@code :id} for every id, so all chapters count as one page. */
    static String page(String address) {
        if (address == null) {
            return "";
        }
        String path = QUERY.matcher(address.strip()).replaceAll("");
        path = PAPER.matcher(path).replaceAll("/p/:id");
        path = ID.matcher(path).replaceAll("/:id");
        return path.substring(0, Math.min(path.length(), MAX_PAGE));
    }
}
