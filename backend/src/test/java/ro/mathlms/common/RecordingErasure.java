package ro.mathlms.common;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** An {@link Erasure} for the module tests: keeps the files a step lists, per folder. */
public class RecordingErasure implements Erasure {

    private final long userId;
    private final Map<String, List<String>> files = new LinkedHashMap<>();

    public RecordingErasure(long userId) {
        this.userId = userId;
    }

    /** The files listed for deletion in {@code storageDir}; empty = none. */
    public List<String> listedForDeletion(String storageDir) {
        return files.getOrDefault(storageDir, List.of());
    }

    @Override
    public long userId() {
        return userId;
    }

    @Override
    public String email() {
        return "u" + userId + "@scoala.ro";
    }

    @Override
    public String fullName() {
        return "Nume";
    }

    @Override
    public void deleteFilesAfterCommit(String storageDir, List<String> names) {
        files.computeIfAbsent(storageDir, key -> new ArrayList<>()).addAll(names);
    }
}
