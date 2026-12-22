package ro.mathlms.common;

/**
 * One module's part of a GDPR Art. 17 erasure. Every step runs in the erasure's own transaction, in {@code @Order},
 * before the account is anonymised; a failing step rolls all of them back.
 */
public interface ErasureStep {

    void erase(Erasure erasure);
}
