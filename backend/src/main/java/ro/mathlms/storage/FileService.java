package ro.mathlms.storage;

import org.springframework.web.multipart.MultipartFile;
import org.springframework.core.io.Resource;

import java.io.IOException;

/**
 * The storage seam. Callers depend on this interface only; which implementation answers is chosen
 * at boot by {@code file.storage.provider} (local | s3), so switching providers is a config change,
 * never a code change. Only the local provider ships now (Faza Q6); an S3/MinIO provider can be
 * dropped in later without touching callers.
 *
 * <p>Contract note — the reference {@link #uploadImage} returns differs by provider: the local impl
 * returns a bare stored filename (served back via a resource handler / download endpoint), while an
 * S3 impl would return an absolute URL. {@link #deleteImage} accepts whatever its own upload returned.
 */
public interface FileService {

    /** Stores the file under {@code path} and returns a reference to it (filename or URL, per provider). */
    String uploadImage(String path, MultipartFile file) throws IOException;

    /** Removes the file previously stored under the given reference. No-op for external URLs. */
    void deleteImage(String path, String imageName) throws IOException;
    // ... (metodele existente)
    /** Încarcă fișierul ca resursă pentru a putea fi descărcat sau afișat în browser. */
    Resource loadImage(String path, String imageName) throws IOException;

    /** Stores a copy of a stored file under a new name (same extension) and returns that name. */
    String copyImage(String path, String imageName) throws IOException;

    /**
     * Stores something that is not a picture (a recording) and returns its name. The caller has checked the content and
     * names the extension itself; nothing the uploader typed reaches the stored name.
     */
    String uploadFile(String path, byte[] content, String extension, String contentType) throws IOException;

    /** The file stored by {@link #uploadFile}; missing = {@link java.io.FileNotFoundException}. */
    default Resource loadFile(String path, String name) throws IOException {
        return loadImage(path, name);
    }

    /** Removes the file stored by {@link #uploadFile}; one already gone is no error. */
    default void deleteFile(String path, String name) throws IOException {
        deleteImage(path, name);
    }

}
