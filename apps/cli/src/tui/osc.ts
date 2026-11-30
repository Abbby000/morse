import { supportsHyperlinks } from "./env";

const OSC_8_OPEN = "\u001b]8;;";
const OSC_8_CLOSE = "\u001b]8;;\u0007";

/** Control bytes in a URL would terminate the OSC sequence early. */
function sanitizeUrl(url: string): string {
  return url.replace(/[\u0000-\u001f\u007f]/g, "");
}

export function hyperlink(text: string, url: string): string {
  return `${OSC_8_OPEN}${sanitizeUrl(url)}\u0007${text}${OSC_8_CLOSE}`;
}

export function hyperlinkLabel(
  url: string,
  enabled = supportsHyperlinks(),
): string {
  return enabled ? hyperlink(url, url) : url;
}
