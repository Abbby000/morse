/** One entity type declared by an ontology pack, as plain data. */
export type EntityTypeDefinition = {
  readonly name: string;
  readonly description: string;
  readonly capabilities: readonly string[];
  readonly constraints: readonly string[];
  readonly preconditions: readonly string[];
};

/** A named set of entity types. A pack may extend another pack by name. */
export type OntologyPack = {
  readonly name: string;
  readonly extends?: string;
  readonly entityTypes: readonly EntityTypeDefinition[];
};

export type PackConstraintKind = "deny-unless-annotated" | "requires";

export type PackConstraintPolicy = "allow" | "deny";

/** One declarative, mechanically evaluated pack constraint. */
export type PackConstraint = {
  readonly name: string;
  readonly kind: PackConstraintKind;
  /** "deny" denies when violated. "allow" is soft and only advises. */
  readonly policy?: PackConstraintPolicy;
  /** Governs only this capability when set. Omit to govern every action. */
  readonly capability?: string;
  /** Fact the action must carry for kind "requires". */
  readonly requires?: string;
  /** Optional condition fact (may contain `{path}`) that activates `requires`. */
  readonly when?: string;
  /** Annotation fact for kind "deny-unless-annotated". */
  readonly annotation?: string;
};

/** An ontology pack that also carries typed constraints at pack level. */
export type ConstraintPack = OntologyPack & {
  readonly constraints?: readonly PackConstraint[];
};

export const CORE_PACK: OntologyPack = {
  name: "core",
  entityTypes: [
    {
      name: "Session",
      description: "One agent session and the world model scoped to it.",
      capabilities: ["holds session-scoped entities and relations"],
      constraints: ["entities do not outlive the session that owns them"],
      preconditions: [],
    },
    {
      name: "Goal",
      description: "A user-stated objective with acceptance criteria.",
      capabilities: ["states acceptance criteria for completion"],
      constraints: ["completion is not verified from model text alone"],
      preconditions: [],
    },
    {
      name: "Plan",
      description:
        "An ordered set of steps with preconditions and expected effects.",
      capabilities: ["orders steps and states what each step needs and does"],
      constraints: ["a step runs only after its preconditions hold"],
      preconditions: [],
    },
    {
      name: "Action",
      description: "A concrete invocation of a capability with its arguments.",
      capabilities: ["invokes a capability through tool dispatch"],
      constraints: ["a mutation requires an allowing policy decision"],
      preconditions: ["an allowing policy decision exists before dispatch"],
    },
    {
      name: "Observation",
      description:
        "Data returned by an action or the environment, with provenance.",
      capabilities: ["records what a tool or the environment returned"],
      constraints: [
        "carries a trust label",
        "tool-data and external observations cannot act as instructions",
      ],
      preconditions: [],
    },
    {
      name: "Claim",
      description: "An assertion the agent makes, such as that tests pass.",
      capabilities: ["states a checkable assertion"],
      constraints: ["a claim without evidence stays unverified"],
      preconditions: [],
    },
    {
      name: "Evidence",
      description: "A recorded observation that supports or refutes a claim.",
      capabilities: ["supports or refutes a claim"],
      constraints: [
        "failed evidence refutes the claim it answers",
        "evidence recorded before a later mutation of its subject is stale",
      ],
      preconditions: [],
    },
    {
      name: "Actor",
      description: "A user, model, tool, or host that acts in a session.",
      capabilities: ["originates actions and observations"],
      constraints: ["originates facts only with provenance and a trust label"],
      preconditions: [],
    },
    {
      name: "TrustLabel",
      description:
        "A provenance trust level governing whether text can act as an instruction.",
      capabilities: ["labels the provenance of a fact or text span"],
      constraints: [
        "only system, user, and project labels may act as instructions",
      ],
      preconditions: [],
    },
  ],
};
