package ro.mathlms.tutor;

/** What one run of an indexer did: texts embedded now, left as they were, rows dropped. */
public record IndexReport(int inserted, int unchanged, int removed) {
}
