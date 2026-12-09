import type {
  EndpointFactory,
  KernelHost,
  ToolDescriptor,
  TransportKind,
} from "./endpoint";
import { toCoreTransport } from "./endpoint";

export type { ToolDescriptor } from "./endpoint";

export interface CreateMorseAgentWithEndpointOptions {
  readonly createEndpoint: EndpointFactory;
  readonly tools?: readonly ToolDescriptor[];
}

export interface CreateMorseAgentWithHostOptions {
  readonly host: KernelHost;
  readonly transport?: TransportKind;
  readonly tools?: readonly ToolDescriptor[];
}

export type CreateMorseAgentOptions =
  CreateMorseAgentWithEndpointOptions | CreateMorseAgentWithHostOptions;

export interface MorseAgent {
  readonly tools: readonly ToolDescriptor[];
  readonly createEndpoint: EndpointFactory;
}

function copyTools(
  tools: readonly ToolDescriptor[] | undefined,
): readonly ToolDescriptor[] {
  if (tools === undefined) {
    return [];
  }
  if (!Array.isArray(tools)) {
    throw new TypeError("createMorseAgent tools must be an array.");
  }
  return tools.map((tool) => {
    if (
      tool === null ||
      typeof tool !== "object" ||
      typeof tool.name !== "string" ||
      tool.name.length === 0
    ) {
      throw new TypeError(
        "createMorseAgent tools must each carry a non-empty name string.",
      );
    }
    return Object.freeze({ name: tool.name });
  });
}

export function createMorseAgent(options: CreateMorseAgentOptions): MorseAgent {
  if (options === null || typeof options !== "object") {
    throw new TypeError(
      "createMorseAgent requires an options object with a createEndpoint factory or a host.",
    );
  }

  let createEndpoint: EndpointFactory;
  if ("createEndpoint" in options) {
    if (typeof options.createEndpoint !== "function") {
      throw new TypeError(
        "createMorseAgent createEndpoint must be a function.",
      );
    }
    createEndpoint = options.createEndpoint;
  } else {
    const host = options.host;
    if (
      host === null ||
      typeof host !== "object" ||
      typeof host.endpointFor !== "function"
    ) {
      throw new TypeError(
        "createMorseAgent host must provide an endpointFor function.",
      );
    }
    const transport = options.transport ?? "embed";
    const coreTransport = toCoreTransport(transport);
    let startPromise: Promise<unknown> | undefined;
    createEndpoint = async () => {
      startPromise ??= host.start();
      await startPromise;
      return host.endpointFor(coreTransport);
    };
  }

  return Object.freeze({
    createEndpoint,
    tools: Object.freeze(copyTools(options.tools)),
  });
}
