import {
  createCapabilityRegistry,
  createKernel,
  toolCapabilityId,
  type CapabilityGrant,
  type CapabilityRegistry,
  type Kernel,
} from "@morse/core";

export function cliToolGrants(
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

export type CliComposition = {
  readonly capabilities: CapabilityRegistry;
  readonly kernel: Kernel;
};

/** Builds the CLI capability set. No library code reads terminal arguments. */
export function composeCli(grants: readonly CapabilityGrant[]): CliComposition {
  return {
    capabilities: createCapabilityRegistry(grants),
    kernel: createKernel(),
  };
}
