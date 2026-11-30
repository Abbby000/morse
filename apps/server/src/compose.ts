import {
  createCapabilityRegistry,
  createKernel,
  toolCapabilityId,
  type CapabilityGrant,
  type CapabilityRegistry,
  type Kernel,
} from "@morse/core";

export function serverToolGrants(
  toolNames: readonly string[],
): readonly CapabilityGrant[] {
  return toolNames.flatMap((name) => {
    const id = toolCapabilityId(name);
    return id === null
      ? []
      : [
          {
            capability: {
              id,
              scope: "shell" as const,
              description: `run ${name}`,
            },
            allowed: true,
          },
        ];
  });
}

export type ServerComposition = {
  readonly capabilities: CapabilityRegistry;
  readonly kernel: Kernel;
};

/** Builds the server capability set. No library code reads HTTP requests. */
export function composeServer(
  grants: readonly CapabilityGrant[],
): ServerComposition {
  return {
    capabilities: createCapabilityRegistry(grants),
    kernel: createKernel(),
  };
}
