package ro.mathlms.common;

/** The export being assembled. */
public interface ExportArchive {

    /** A top-level entry of manifest.json; each name once. */
    void put(String name, Object value);

    /** A stored file for the ZIP, as {@code entryName}; left out if the storage no longer has it. */
    void attach(String entryName, String storageDir, String storedName);
}
