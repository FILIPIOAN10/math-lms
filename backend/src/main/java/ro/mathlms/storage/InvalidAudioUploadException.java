package ro.mathlms.storage;

/** A rejected recording: too long, or not one of the two kinds the browsers record. */
public class InvalidAudioUploadException extends RuntimeException {
    public InvalidAudioUploadException(String message) {
        super(message);
    }
}
