export type WheelDirection = "up" | "down" | null;

function directionFor(code: number): WheelDirection {
  if (code === 64 || code === 4) return "up";
  if (code === 65 || code === 5) return "down";
  return null;
}

export function wheelDirection(text: string): WheelDirection {
  let result: WheelDirection = null;
  const sgr = /\u001b\[<(\d+);(\d+);(\d+)([mM])/g;
  let match: RegExpExecArray | null;
  while ((match = sgr.exec(text)) !== null) {
    if (match[4] === "m") continue;
    const direction = directionFor(Number(match[1]));
    if (direction !== null) result = direction;
  }
  const legacy = /\u001b\[M([\u0020-\u007e])/g;
  while ((match = legacy.exec(text)) !== null) {
    const direction = directionFor((match[1] ?? "").charCodeAt(0) - 32);
    if (direction !== null) result = direction;
  }
  return result;
}
