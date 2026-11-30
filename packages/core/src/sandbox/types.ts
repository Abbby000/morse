export type SandboxPolicy = {
  readonly allowedRoots: readonly string[];
  readonly allowNetwork: boolean;
  readonly maxCommandMs: number;
  readonly maxOutputBytes: number;
};

export const OPEN_POLICY: SandboxPolicy = {
  allowedRoots: [],
  allowNetwork: true,
  maxCommandMs: 0,
  maxOutputBytes: 0,
};

export type PathCheck = {
  readonly allowed: boolean;
  readonly reason?: string;
};
