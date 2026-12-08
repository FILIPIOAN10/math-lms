package ro.mathlms.simulation;

/** A simulation that cannot be done now (weekly limit, bank too small, nothing to self-grade): a 409 with the reason. */
public class SimulationException extends RuntimeException {

    public SimulationException(String message) {
        super(message);
    }
}
