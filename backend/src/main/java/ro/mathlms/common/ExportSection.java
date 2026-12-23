package ro.mathlms.common;

/**
 * One module's part of the GDPR Art. 15 export, read in the export's own transaction. {@code @Order} is the order of the
 * entries in manifest.json.
 */
public interface ExportSection {

    void export(long userId, ExportArchive archive);
}
