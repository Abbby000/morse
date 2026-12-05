export type Prioritized = {
  readonly id: string;
  readonly priority: number;
};

export function byPriority<T extends Prioritized>(a: T, b: T): number {
  return b.priority - a.priority || a.id.localeCompare(b.id);
}
