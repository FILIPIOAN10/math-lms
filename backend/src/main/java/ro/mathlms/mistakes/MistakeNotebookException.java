package ro.mathlms.mistakes;

/** A notebook request that cannot be done now (a retry whose key is still hidden, a bad answer shape): a 409. */
public class MistakeNotebookException extends RuntimeException {

    public MistakeNotebookException(String message) {
        super(message);
    }
}
