package ro.mathlms.gdpr;

import org.springframework.core.io.Resource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ro.mathlms.auth.UserNotFoundException;
import ro.mathlms.common.ExportArchive;
import ro.mathlms.common.ExportSection;
import ro.mathlms.storage.FileService;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/**
 * GDPR Art. 15 — assembles everything the platform holds about a user and returns it as a ZIP (a {@code manifest.json}
 * plus the uploaded pictures). Each module writes its own {@link ExportSection}; a new module with personal data adds
 * one. Synchronous: the data volume per student is small. Read-only.
 */
@Service
public class GdprExportService {

    private final UserRepository userRepository;
    private final FileService fileService;
    private final ObjectMapper objectMapper;
    private final List<ExportSection> sections;

    public GdprExportService(UserRepository userRepository, FileService fileService, ObjectMapper objectMapper,
                             List<ExportSection> sections) {
        this.userRepository = userRepository;
        this.fileService = fileService;
        this.objectMapper = objectMapper;
        this.sections = List.copyOf(sections); // Spring hands them over in @Order, the order of manifest.json
    }

    /** Builds the ZIP archive for the account identified by {@code email}. */
    @Transactional(readOnly = true)
    public byte[] exportZip(String email) {
        User user = userRepository.findByEmail(email)
                .orElseThrow(() -> new UserNotFoundException("No account for " + email));
        Archive archive = new Archive();
        archive.put("exportedAt", Instant.now().toString());
        sections.forEach(section -> section.export(user.getId(), archive));
        return zip(archive);
    }

    private byte[] zip(Archive archive) {
        ByteArrayOutputStream buffer = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(buffer)) {
            zip.putNextEntry(new ZipEntry("manifest.json"));
            zip.write(objectMapper.writerWithDefaultPrettyPrinter().writeValueAsBytes(archive.manifest));
            zip.closeEntry();

            for (Attachment file : archive.files) {
                add(zip, file);
            }
        } catch (JacksonException e) {
            throw new IllegalStateException("Could not serialize the export manifest", e);
        } catch (IOException e) {
            throw new UncheckedIOException("Could not build the export archive", e);
        }
        return buffer.toByteArray();
    }

    private void add(ZipOutputStream zip, Attachment file) throws IOException {
        Resource stored;
        try {
            stored = fileService.loadImage(file.storageDir(), file.storedName());
        } catch (IOException missing) {
            // A picture referenced in the DB but gone from storage shouldn't break the whole export.
            return;
        }
        zip.putNextEntry(new ZipEntry(file.entryName()));
        try (InputStream in = stored.getInputStream()) {
            in.transferTo(zip);
        }
        zip.closeEntry();
    }

    private record Attachment(String entryName, String storageDir, String storedName) {
    }

    /** What the sections fill in: the manifest's entries and the files that go beside it. */
    private static final class Archive implements ExportArchive {

        private final Map<String, Object> manifest = new LinkedHashMap<>();
        private final List<Attachment> files = new ArrayList<>();

        @Override
        public void put(String name, Object value) {
            if (manifest.containsKey(name)) {
                throw new IllegalStateException("Two export sections write " + name);
            }
            manifest.put(name, value);
        }

        @Override
        public void attach(String entryName, String storageDir, String storedName) {
            files.add(new Attachment(entryName, storageDir, storedName));
        }
    }
}
