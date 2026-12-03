package ro.mathlms.simulation;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;

/**
 * Picks the questions of one EN simulation (6.3), with no database in sight: six per section, like the exam -
 * SUBIECTUL I six grile, II six short answers, III six problems with requirements a), b).
 * <ul>
 *   <li>never seen first: a question the student already answered comes only when the unseen ones run out;</li>
 *   <li>coverage: two questions of SUBIECTUL I are never on the same chapter; II and III prefer different chapters;</li>
 *   <li>weak chapters (where the student loses points) come first but take at most 2 + 2 + 1 = 5 of the 18 places
 *       (under 30%), so the paper stays a real EN paper and not a drill;</li>
 *   <li>a seed decides the rest, so the same seed gives the same paper (tests, and an attempt can be re-created).</li>
 * </ul>
 * A section that cannot be filled is named in {@link Paper#missing()}: the caller refuses the simulation.
 */
public final class EnSimulationGenerator {

    public static final int PER_SECTION = 6;

    private EnSimulationGenerator() {
    }

    public enum Section {
        I("SUBIECTUL I", 2, true),
        II("SUBIECTUL al II-lea", 2, false),
        III("SUBIECTUL al III-lea", 1, false);

        private final String heading;
        private final int weakCap;
        private final boolean distinctChapters;

        Section(String heading, int weakCap, boolean distinctChapters) {
            this.heading = heading;
            this.weakCap = weakCap;
            this.distinctChapters = distinctChapters;
        }

        /** The heading the paper's questions sit under, as on the exam (EnChapterLinks and the badges read it). */
        public String heading() {
            return heading;
        }
    }

    /** One question the paper may use. {@code chapterId} null = linked to no chapter (counts as its own). */
    public record Candidate(long itemId, Section section, Long chapterId, boolean seen, boolean weak) {
    }

    /** The picked item ids per section, in paper order, and the sections the bank could not fill. */
    public record Paper(Map<Section, List<Long>> picks, List<Section> missing) {

        public List<Long> items(Section section) {
            return picks.getOrDefault(section, List.of());
        }

        public List<Long> all() {
            List<Long> all = new ArrayList<>();
            for (Section s : Section.values()) {
                all.addAll(items(s));
            }
            return all;
        }
    }

    public static Paper generate(List<Candidate> bank, long seed) {
        Map<Section, List<Long>> picks = new EnumMap<>(Section.class);
        List<Section> missing = new ArrayList<>();
        for (Section section : Section.values()) {
            List<Candidate> pool = new ArrayList<>(bank.stream().filter(c -> c.section() == section)
                    .sorted(Comparator.comparingLong(Candidate::itemId)).toList());
            java.util.Collections.shuffle(pool, new Random(seed * 31 + section.ordinal()));
            pool.sort(Comparator.comparing(Candidate::seen)); // stable: unseen first, shuffled within
            List<Long> chosen = pick(pool, section);
            if (chosen.size() < PER_SECTION) {
                missing.add(section);
            }
            picks.put(section, chosen);
        }
        return new Paper(picks, missing);
    }

    private static List<Long> pick(List<Candidate> pool, Section section) {
        List<Long> chosen = new ArrayList<>();
        Set<Object> chapters = new HashSet<>();
        int weak = 0;
        // 1. weak chapters, up to the cap; 2. the rest on new chapters; 3. whatever is left (the cap is a preference,
        // never a reason for a short paper), on any chapter for II and III, still on new chapters for I.
        for (int pass = 1; pass <= 3 && chosen.size() < PER_SECTION; pass++) {
            for (Candidate c : pool) {
                if (chosen.size() >= PER_SECTION) {
                    break;
                }
                if (chosen.contains(c.itemId())) {
                    continue;
                }
                if (pass == 1 && !c.weak()) {
                    continue;
                }
                if (pass < 3 && c.weak() && weak >= section.weakCap) {
                    continue;
                }
                Object chapter = c.chapterId() == null ? "item:" + c.itemId() : c.chapterId();
                if ((pass < 3 || section.distinctChapters) && chapters.contains(chapter)) {
                    continue;
                }
                chosen.add(c.itemId());
                chapters.add(chapter);
                if (c.weak()) {
                    weak++;
                }
            }
        }
        return chosen;
    }
}
