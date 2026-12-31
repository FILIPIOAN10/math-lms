package ro.mathlms.storage;

import org.springframework.http.MediaType;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;

/**
 * A recording made in the browser: WebM (Chrome, Firefox, Edge) or MP4 (Safari), known by its first bytes - the declared
 * type and the file's name are ignored - and at most a megabyte, several times what a minute of speech takes.
 */
public record AudioUpload(byte[] content, Kind kind) {

    public static final int MAX_BYTES = 1024 * 1024;
    private static final byte[] EBML = {0x1A, 0x45, (byte) 0xDF, (byte) 0xA3};
    /** The WebM header names its document type within its first few dozen bytes. */
    private static final int HEADER = 64;

    public enum Kind {
        WEBM(".webm", MediaType.parseMediaType("audio/webm")),
        MP4(".mp4", MediaType.parseMediaType("audio/mp4"));

        private final String extension;
        private final MediaType type;

        Kind(String extension, MediaType type) {
            this.extension = extension;
            this.type = type;
        }

        public String extension() {
            return extension;
        }

        public MediaType type() {
            return type;
        }

        /** How a stored recording goes back to the browser, by the name we gave it. */
        public static Kind ofName(String name) {
            return name.endsWith(MP4.extension) ? MP4 : WEBM;
        }
    }

    public static AudioUpload read(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new InvalidAudioUploadException("Înregistrarea e goală. Încearcă din nou.");
        }
        if (file.getSize() > MAX_BYTES) {
            throw new InvalidAudioUploadException("Înregistrarea e prea lungă: cel mult un minut.");
        }
        byte[] bytes;
        try {
            bytes = file.getBytes();
        } catch (IOException e) {
            throw new UncheckedIOException("Could not read the recording", e);
        }
        Kind kind = kindOf(bytes);
        if (kind == null) {
            throw new InvalidAudioUploadException("Fișierul nu e o înregistrare audio (WebM sau MP4).");
        }
        if (hasVideoTrack(bytes, kind)) {
            throw new InvalidAudioUploadException("Fișierul conține imagine, nu doar sunet.");
        }
        return new AudioUpload(bytes, kind);
    }

    /**
     * Both containers hold films too. MP4: a track's handler box ({@code hdlr}, version and flags, a zero field, then
     * the kind) says {@code vide}. WebM: the codec of a picture track starts with one of these names.
     */
    static boolean hasVideoTrack(byte[] bytes, Kind kind) {
        String raw = new String(bytes, StandardCharsets.ISO_8859_1);
        if (kind == Kind.WEBM) {
            return raw.contains("V_VP") || raw.contains("V_AV1") || raw.contains("V_MPEG");
        }
        for (int at = raw.indexOf("hdlr"); at >= 0; at = raw.indexOf("hdlr", at + 1)) {
            if (raw.startsWith("vide", at + 4 + 8)) {
                return true;
            }
        }
        return false;
    }

    private static Kind kindOf(byte[] bytes) {
        if (startsWith(bytes, 0, EBML)
                && new String(bytes, 0, Math.min(bytes.length, HEADER), StandardCharsets.ISO_8859_1).contains("webm")) {
            return Kind.WEBM;
        }
        return startsWith(bytes, 4, "ftyp".getBytes(StandardCharsets.US_ASCII)) ? Kind.MP4 : null;
    }

    private static boolean startsWith(byte[] bytes, int offset, byte[] signature) {
        if (bytes.length < offset + signature.length) {
            return false;
        }
        for (int i = 0; i < signature.length; i++) {
            if (bytes[offset + i] != signature[i]) {
                return false;
            }
        }
        return true;
    }
}
