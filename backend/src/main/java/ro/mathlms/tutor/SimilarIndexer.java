package ro.mathlms.tutor;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import ro.mathlms.ingest.TextEmbedder;
import ro.mathlms.tutor.TutorClient.IndexReport;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * „Dă-mi una asemănătoare": one embedding per question of the bank and per worked example, in {@code similar_index}
 * (V71). Only the statements are embedded, never a solution or anything a student wrote. A run embeds what is new,
 * changed ({@code content_hash}) or embedded by another model; the rest stays. The Python twin is
 * {@code tutor.similar_index}: either may run over the other's rows.
 *
 * <p>Saved batch by batch, with no transaction open while Google is asked: a run that fails half-way keeps what it has
 * paid for, and a changed statement keeps its old row until the new one is there.
 */
@Component
public class SimilarIndexer {

    private static final int BATCH = 100;

    private enum Kind {
        ITEM("item_id", "quiz_items"), EXAMPLE("example_id", "en_chapter_examples");

        private final String column;
        private final String table;

        Kind(String column, String table) {
            this.column = column;
            this.table = table;
        }
    }

    private record Source(Kind kind, long id) {
    }

    private final JdbcTemplate jdbc;
    private final TransactionTemplate transaction;
    private final TextEmbedder embedder;

    public SimilarIndexer(JdbcTemplate jdbc, TransactionTemplate transaction, TextEmbedder embedder) {
        this.jdbc = jdbc;
        this.transaction = transaction;
        this.embedder = embedder;
    }

    public IndexReport run() {
        Map<Source, String> wanted = statements();
        Set<Source> unchanged = new HashSet<>();
        Map<Source, Long> outdated = new HashMap<>();
        List<Object[]> gone = new ArrayList<>();
        jdbc.query("SELECT id, item_id, example_id, content_hash, embedded_with FROM similar_index", rs -> {
            long itemId = rs.getLong("item_id");
            Source source = rs.wasNull() ? new Source(Kind.EXAMPLE, rs.getLong("example_id")) : new Source(Kind.ITEM, itemId);
            String text = wanted.get(source);
            if (text == null) {
                gone.add(new Object[]{rs.getLong("id")});  // its statement is blank now
            } else if (embedder.model().equals(rs.getString("embedded_with"))
                    && PassageText.hash(text).equals(rs.getString("content_hash"))) {
                unchanged.add(source);
            } else {
                outdated.put(source, rs.getLong("id"));
            }
        });
        jdbc.batchUpdate("DELETE FROM similar_index WHERE id = ?", gone);

        List<Source> fresh = wanted.keySet().stream().filter(source -> !unchanged.contains(source)).toList();
        for (int start = 0; start < fresh.size(); start += BATCH) {
            List<Source> batch = fresh.subList(start, Math.min(start + BATCH, fresh.size()));
            List<String> vectors = Vectors.of(embedder, batch.stream().map(wanted::get).toList());
            transaction.executeWithoutResult(status -> save(batch, wanted, vectors, outdated));
        }
        return new IndexReport(fresh.size(), unchanged.size(), gone.size() + outdated.size());
    }

    /** What to embed: every question's and example's statement, without the blank ones. */
    private Map<Source, String> statements() {
        Map<Source, String> wanted = new LinkedHashMap<>();
        for (Kind kind : Kind.values()) {
            jdbc.query("SELECT id, statement FROM " + kind.table + " ORDER BY id", rs -> {
                String text = PassageText.strip(PassageText.withoutFigureLinks(rs.getString("statement")));
                if (!text.isEmpty()) {
                    wanted.put(new Source(kind, rs.getLong("id")), text);
                }
            });
        }
        return wanted;
    }

    private void save(List<Source> batch, Map<Source, String> wanted, List<String> vectors, Map<Source, Long> outdated) {
        for (int i = 0; i < batch.size(); i++) {
            Source source = batch.get(i);
            if (outdated.containsKey(source)) {
                jdbc.update("DELETE FROM similar_index WHERE id = ?", outdated.get(source));
            }
            // Through the source's own row: one deleted while Google was answering simply adds nothing.
            jdbc.update("INSERT INTO similar_index (" + source.kind.column + ", content_hash, embedded_with, embedding)"
                            + " SELECT id, ?, ?, ?::vector FROM " + source.kind.table + " WHERE id = ? ON CONFLICT DO NOTHING",
                    PassageText.hash(wanted.get(source)), embedder.model(), vectors.get(i), source.id);
        }
    }
}
