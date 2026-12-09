import { SPINNER_FRAMES, type SpinnerFrame } from "./theme/glyphs";

/**
 * Screen-reader attributes and motion preferences as plain values.
 *
 * Hosts spread or map these values onto their own elements. A web host
 * uses them as DOM attributes. A terminal host uses the labels and the
 * motion flag for its spinner and status lines. This module reads no
 * platform state. Hosts pass the motion preference in.
 */

export type LiveRegionPoliteness = "polite" | "assertive";

export type LiveRegionAttributes = {
  readonly role: "status" | "alert";
  readonly "aria-live": LiveRegionPoliteness;
  readonly "aria-atomic": "true" | "false";
};

/**
 * Attributes for a region that announces changes to assistive tech.
 * Polite regions take the implicit status role. Assertive regions
 * take the alert role. Atomic regions announce as a whole.
 */
export function liveRegionAttributes(
  options: {
    readonly politeness?: LiveRegionPoliteness;
    readonly atomic?: boolean;
  } = {},
): LiveRegionAttributes {
  const politeness = options.politeness ?? "polite";
  return Object.freeze({
    role: politeness === "assertive" ? ("alert" as const) : ("status" as const),
    "aria-live": politeness,
    "aria-atomic":
      (options.atomic ?? true) ? ("true" as const) : ("false" as const),
  });
}

/**
 * Attributes for a streaming region. Politeness stays polite and the
 * region stays non-atomic, so only the changed nodes announce instead
 * of the whole growing text on every chunk.
 */
export function streamingLiveRegionAttributes(): LiveRegionAttributes {
  return liveRegionAttributes({ politeness: "polite", atomic: false });
}

/** An aria-label attribute, or no attribute when the label is blank. */
export function labelAttributes(
  label: string,
): { readonly "aria-label": string } | Readonly<Record<string, never>> {
  const text = label.trim();
  if (text.length === 0) return Object.freeze({});
  return Object.freeze({ "aria-label": text });
}

/** An aria-labelledby attribute, or no attribute when the id is blank. */
export function labelledByAttributes(
  id: string,
): { readonly "aria-labelledby": string } | Readonly<Record<string, never>> {
  const text = id.trim();
  if (text.length === 0) return Object.freeze({});
  return Object.freeze({ "aria-labelledby": text });
}

export type ProgressbarAttributes = {
  readonly role: "progressbar";
  readonly "aria-label"?: string;
  readonly "aria-valuemin": 0;
  readonly "aria-valuemax": number;
  readonly "aria-valuenow": number;
  readonly "aria-valuetext"?: string;
};

/**
 * Attributes for a determinate progressbar. The value clamps into the
 * range from zero to max. A missing or non-positive max falls back to
 * one. Blank labels and value text drop their attribute.
 */
export function progressbarAttributes(input: {
  readonly label: string;
  readonly value: number;
  readonly max?: number;
  readonly valueText?: string;
}): ProgressbarAttributes {
  const max =
    input.max !== undefined && Number.isFinite(input.max) && input.max > 0
      ? input.max
      : 1;
  const value = Number.isFinite(input.value) ? input.value : 0;
  const now = Math.min(Math.max(value, 0), max);
  const label = input.label.trim();
  const valueText = input.valueText?.trim() ?? "";
  return Object.freeze({
    role: "progressbar" as const,
    ...(label.length > 0 ? { "aria-label": label } : {}),
    "aria-valuemin": 0 as const,
    "aria-valuemax": max,
    "aria-valuenow": now,
    ...(valueText.length > 0 ? { "aria-valuetext": valueText } : {}),
  });
}

/** The motion preference token a host reads from its platform. */
export type MotionPreference = "no-preference" | "reduce";

/** The token that asks hosts to hold animation still. */
export const REDUCED_MOTION_TOKEN: MotionPreference = "reduce";

/** The CSS media query a web host matches against this preference. */
export const REDUCED_MOTION_MEDIA_QUERY =
  "(prefers-reduced-motion: reduce)" as const;

export function isReducedMotion(preference: MotionPreference): boolean {
  return preference === REDUCED_MOTION_TOKEN;
}

/**
 * The spinner frame for a tick index. Reduced motion holds the first
 * frame still. Full motion cycles through every frame and wraps.
 */
export function spinnerFrameAt(
  index: number,
  preference: MotionPreference,
): SpinnerFrame {
  const first: SpinnerFrame = SPINNER_FRAMES[0];
  if (isReducedMotion(preference)) return first;
  const step = Number.isFinite(index) ? Math.trunc(index) : 0;
  const offset =
    ((step % SPINNER_FRAMES.length) + SPINNER_FRAMES.length) %
    SPINNER_FRAMES.length;
  return SPINNER_FRAMES[offset] ?? first;
}
