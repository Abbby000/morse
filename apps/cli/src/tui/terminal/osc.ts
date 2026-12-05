import { supportsHyperlinks } from "../env";

const OSC_8_OPEN = "\u001b]8;;";
const OSC_8_CLOSE = "\u001b]8;;\u0007";
const OSC_8_LINK = /\u001b\]8;;([^\u0000-\u001f\u007f]+)\u0007/y;

export type HyperlinkSegment = {
  readonly text: string;
  readonly url?: string;
};

/**
 * Splits text into plain runs and OSC 8 links. An open sequence without a
 * printable URI or without a matching close stays literal text.
 */
export function parseHyperlinks(text: string): readonly HyperlinkSegment[] {
  const segments: HyperlinkSegment[] = [];
  let plain = "";
  const flush = (): void => {
    if (plain !== "") {
      segments.push({ text: plain });
      plain = "";
    }
  };

  let index = 0;
  while (index < text.length) {
    OSC_8_LINK.lastIndex = index;
    const open = OSC_8_LINK.exec(text);
    if (open !== null) {
      const url = open[1];
      const bodyStart = index + open[0].length;
      const close = text.indexOf(OSC_8_CLOSE, bodyStart);
      if (url !== undefined && close !== -1) {
        flush();
        segments.push({ text: text.slice(bodyStart, close), url });
        index = close + OSC_8_CLOSE.length;
        continue;
      }
    }
    plain += text[index];
    index += 1;
  }
  flush();
  return segments;
}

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
