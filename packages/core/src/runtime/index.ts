/**
 * Runtime confinement module. Exports the PEP_STEPS, createExecutionRequest
 * and the runtime filesystem/process wrappers. Every action crosses the PEP
 * gate; the runtime wraps lower-level access.
 */
export * from "./fs";
export * from "./process";
