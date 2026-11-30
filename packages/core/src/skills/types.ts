declare const skillBrand: unique symbol;

export type SkillId = string & { readonly [skillBrand]: true };

export type Skill = {
  readonly id: SkillId;
  readonly name: string;
  readonly description: string;
  readonly body: string;
  readonly tools: readonly string[];
};

export type SkillRegistry = {
  readonly get: (id: SkillId | string) => Skill | undefined;
  readonly list: () => readonly Skill[];
  readonly select: (ids: readonly (SkillId | string)[]) => readonly Skill[];
};
