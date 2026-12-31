package ro.mathlms.common;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.Arrays;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * The teacher's link to a YouTube clip, read down to the clip's id: {@code youtube.com/watch?v=<id>} or
 * {@code youtu.be/<id>}, nothing else. Only the id is ever kept and the page builds the address itself, so a student's
 * page never loads an address somebody typed.
 */
public final class VideoLink {

    static final String REFUSED = "Pune un link de YouTube: youtube.com/watch?v=… sau youtu.be/…";

    private static final Set<String> WATCH_HOSTS = Set.of("youtube.com", "www.youtube.com", "m.youtube.com");
    private static final Pattern ID = Pattern.compile("[A-Za-z0-9_-]{11}");

    private VideoLink() {
    }

    /** The clip's id; null for a blank link. An {@link IllegalArgumentException} says to the teacher what is accepted. */
    public static String idOf(String link) {
        if (link == null || link.isBlank()) {
            return null;
        }
        String text = link.strip();
        URI uri;
        try {
            uri = new URI(text.contains("://") ? text : "https://" + text);
        } catch (URISyntaxException e) {
            throw new IllegalArgumentException(REFUSED, e);
        }
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
        String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase(Locale.ROOT);
        String path = uri.getPath() == null ? "" : uri.getPath();
        String id = null;
        if (scheme.equals("https") || scheme.equals("http")) {
            if (host.equals("youtu.be") && path.length() > 1) {
                id = path.substring(1);
            } else if (WATCH_HOSTS.contains(host) && path.equals("/watch") && uri.getQuery() != null) {
                id = Arrays.stream(uri.getQuery().split("&")).filter(p -> p.startsWith("v="))
                        .map(p -> p.substring(2)).findFirst().orElse(null);
            }
        }
        if (id == null || !ID.matcher(id).matches()) {
            throw new IllegalArgumentException(REFUSED);
        }
        return id;
    }
}
