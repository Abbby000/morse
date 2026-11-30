import {
  createCapabilityRegistry,
  toolCapabilityId,
  type CapabilityGrant,
  type CapabilityRegistry,
} from "./capabilities";
import { OPEN_POLICY, type SandboxPolicy } from "./sandbox";

export type RuntimeComposition = {
  readonly capabilities: CapabilityRegistry;
  readonly sandbox: SandboxPolicy;
};

export function toolGrants(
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

export function composeRuntime(
  grants: readonly CapabilityGrant[],
  sandbox: SandboxPolicy = OPEN_POLICY,
): RuntimeComposition {
  return {
    capabilities: createCapabilityRegistry(grants),
    sandbox,
  };
}
