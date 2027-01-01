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
 * SUBIECTUL I six grile, II six grile or numbers, III six problems with requirements a), b).
 * <ul>
 *   <li>a question stays in its own section; only when SUBIECTUL I or II runs short do grile the other one did not use
 *       stand in, after all of its own;</li>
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

    /**
     * One question the paper may use. {@code chapterId} null = linked to no chapter (counts as its own). Only a
     * {@code grila} may stand in for what the other one of SUBIECTUL I and II lacks.
     */
    public record Candidate(long itemId, Section section, Long chapterId, boolean seen, boolean weak, boolean grila) {

        /** A question of its section's usual kind: grile in SUBIECTUL I, numbers in II, problems in III. */
        public Candidate(long itemId, Section section, Long chapterId, boolean seen, boolean weak) {
            this(itemId, section, chapterId, seen, weak, section == Section.I);
        }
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
        Map<Section, List<Candidate>> chosen = new EnumMap<>(Section.class);
        for (Section section : Section.values()) {
            List<Candidate> own = new ArrayList<>();
            pick(shuffled(bank, section, seed), section, own);
            chosen.put(section, own);
        }
        standIn(bank, chosen, Section.I, Section.II, seed);
        standIn(bank, chosen, Section.II, Section.I, seed);
        Map<Section, List<Long>> picks = new EnumMap<>(Section.class);
        chosen.forEach((section, questions) -> picks.put(section, questions.stream().map(Candidate::itemId).toList()));
        return new Paper(picks, picks.keySet().stream().filter(s -> picks.get(s).size() < PER_SECTION).toList());
    }

    /** Fills what {@code section} still lacks with the grile {@code other} did not use. */
    private static void standIn(List<Candidate> bank, Map<Section, List<Candidate>> chosen, Section section,
                                Section other, long seed) {
        if (chosen.get(section).size() < PER_SECTION) {
            pick(shuffled(bank, other, seed).stream()
                    .filter(c -> c.grila() && !chosen.get(other).contains(c)).toList(), section, chosen.get(section));
        }
    }

    /** The section's questions, unseen first, in the seed's order. */
    private static List<Candidate> shuffled(List<Candidate> bank, Section section, long seed) {
        List<Candidate> pool = new ArrayList<>(bank.stream().filter(c -> c.section() == section)
                .sorted(Comparator.comparingLong(Candidate::itemId)).toList());
        java.util.Collections.shuffle(pool, new Random(seed * 31 + section.ordinal()));
        pool.sort(Comparator.comparing(Candidate::seen)); // stable: unseen first, shuffled within
        return pool;
    }

    /** Adds questions of {@code pool} to the ones already {@code chosen} for the section, until it has six. */
    private static void pick(List<Candidate> pool, Section section, List<Candidate> chosen) {
        Set<Object> chapters = new HashSet<>(chosen.stream().map(EnSimulationGenerator::chapterKey).toList());
        int weak = (int) chosen.stream().filter(Candidate::weak).count();
        // 1. weak chapters, up to the cap; 2. the rest on new chapters; 3. whatever is left (the cap is a preference,
        // never a reason for a short paper), on any chapter for II and III, still on new chapters for I.
        for (int pass = 1; pass <= 3 && chosen.size() < PER_SECTION; pass++) {
            for (Candidate c : pool) {
                if (chosen.size() >= PER_SECTION) {
                    break;
                }
                if (chosen.contains(c)) {
                    continue;
                }
                if (pass == 1 && !c.weak()) {
                    continue;
                }
                if (pass < 3 && c.weak() && weak >= section.weakCap) {
                    continue;
                }
                Object chapter = chapterKey(c);
                if ((pass < 3 || section.distinctChapters) && chapters.contains(chapter)) {
                    continue;
                }
                chosen.add(c);
                chapters.add(chapter);
                if (c.weak()) {
                    weak++;
                }
            }
        }
    }

    private static Object chapterKey(Candidate c) {
        return c.chapterId() == null ? "item:" + c.itemId() : c.chapterId();
    }
}
