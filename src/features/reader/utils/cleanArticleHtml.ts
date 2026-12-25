/**
 * Pure HTML & text cleanup helpers for article extraction (Tier 1 & post-Tier 2).
 * Removes hidden screen-reader / decorative nodes (such as BBC's ", external"
 * spans) without removing legitimate figures or images, and collapses stray
 * space-before-punctuation artifacts left behind after removal.
 */

const HIDDEN_CLASS_TOKENS = new Set([
  "visually-hidden",
  "sr-only",
  "u-hidden-visually",
  "offscreen",
]);

const PROTECTED_MEDIA_TAGS = new Set(["figure", "img", "picture", "video"]);
const VOID_TAGS = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr",
]);

function parseAttrs(attrs: string): Map<string, string | true> {
  const result = new Map<string, string | true>();
  let i = 0;
  const len = attrs.length;
  while (i < len) {
    while (i < len && /\s/.test(attrs[i]!)) i += 1;
    if (i >= len) break;
    const nameStart = i;
    while (i < len && !/[\s=/>]/.test(attrs[i]!)) i += 1;
    if (i === nameStart) {
      i += 1;
      continue;
    }
    const name = attrs.slice(nameStart, i).toLowerCase();
    while (i < len && /\s/.test(attrs[i]!)) i += 1;
    if (attrs[i] !== "=") {
      if (!result.has(name)) {
        result.set(name, true);
      }
      continue;
    }
    i += 1;
    while (i < len && /\s/.test(attrs[i]!)) i += 1;
    let value = "";
    const quote = attrs[i];
    if (quote === '"' || quote === "'") {
      i += 1;
      const valStart = i;
      while (i < len && attrs[i] !== quote) i += 1;
      value = attrs.slice(valStart, i);
      if (i < len) i += 1;
    } else {
      const valStart = i;
      while (i < len && !/[\s>]/.test(attrs[i]!)) i += 1;
      value = attrs.slice(valStart, i);
    }
    if (!result.has(name)) {
      result.set(name, value);
    }
  }
  return result;
}

function readAttr(attrs: string, name: string): string | null {
  const value = parseAttrs(attrs).get(name.toLowerCase());
  return typeof value === "string" ? value : null;
}

function hasBooleanAttr(attrs: string, name: string): boolean {
  return parseAttrs(attrs).has(name.toLowerCase());
}

function isHiddenNode(tag: string, attrs: string): boolean {
  if (PROTECTED_MEDIA_TAGS.has(tag)) {
    return false;
  }

  const classAttr = readAttr(attrs, "class");
  if (classAttr) {
    const tokens = classAttr.toLowerCase().split(/\s+/);
    for (const token of tokens) {
      if (
        HIDDEN_CLASS_TOKENS.has(token) ||
        /(?:^|[-_])visually[-_]?hidden$/i.test(token) ||
        /(?:^|[-_])sr[-_]only$/i.test(token)
      ) {
        return true;
      }
    }
  }

  const ariaHidden = readAttr(attrs, "aria-hidden");
  if (ariaHidden && ariaHidden.trim().toLowerCase() === "true") {
    return true;
  }

  if (hasBooleanAttr(attrs, "hidden")) {
    return true;
  }

  const style = readAttr(attrs, "style");
  if (style) {
    const normalizedStyle = style.toLowerCase();
    if (
      /(?:^|;)\s*display\s*:\s*none\s*(?:!important)?\s*(?:;|$)/.test(
        normalizedStyle
      ) ||
      /(?:^|;)\s*visibility\s*:\s*hidden\s*(?:!important)?\s*(?:;|$)/.test(
        normalizedStyle
      )
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Removes hidden accessibility/decorative elements using balanced tag scanning
 * so nested spans/divs inside hidden wrappers are removed completely without
 * swallowing sibling content or legitimate `<figure>` / `<img>` elements.
 */
export function stripHiddenElements(html: string): string {
  const tagPattern = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)\b([^>]*)>/g;
  const parts: string[] = [];
  let cursor = 0;
  let match: RegExpExecArray | null;

  while ((match = tagPattern.exec(html))) {
    const isClosing = match[1] === "/";
    if (isClosing) {
      continue;
    }
    const tag = (match[2] ?? "").toLowerCase();
    const attrs = match[3] ?? "";
    const selfClosing = attrs.trimEnd().endsWith("/") || VOID_TAGS.has(tag);

    if (!isHiddenNode(tag, attrs)) {
      continue;
    }

    if (selfClosing) {
      parts.push(html.slice(cursor, match.index));
      cursor = tagPattern.lastIndex;
      continue;
    }

    // Find the matching closing tag while tracking nesting of the same tag.
    let depth = 1;
    const innerStart = tagPattern.lastIndex;
    const nestedPattern = new RegExp(`<(/?)(${tag})\\b([^>]*)>`, "gi");
    nestedPattern.lastIndex = innerStart;
    let endIndex = -1;
    let innerEnd = innerStart;
    let nestedMatch: RegExpExecArray | null;

    while ((nestedMatch = nestedPattern.exec(html))) {
      const nestedClosing = nestedMatch[1] === "/";
      const nestedAttrs = nestedMatch[3] ?? "";
      const nestedSelfClosing =
        nestedAttrs.trimEnd().endsWith("/") || VOID_TAGS.has(tag);
      if (nestedSelfClosing) {
        continue;
      }
      if (nestedClosing) {
        depth -= 1;
        if (depth === 0) {
          innerEnd = nestedMatch.index;
          endIndex = nestedPattern.lastIndex;
          break;
        }
      } else {
        depth += 1;
      }
    }

    if (endIndex < 0) {
      continue;
    }

    const innerHtml = html.slice(innerStart, innerEnd);
    // Never drop a hidden wrapper if it contains a real figure/image inside.
    if (/<(?:img|figure|picture)\b/i.test(innerHtml)) {
      continue;
    }

    parts.push(html.slice(cursor, match.index));
    cursor = endIndex;
    tagPattern.lastIndex = endIndex;
  }

  if (cursor === 0) {
    return html;
  }
  parts.push(html.slice(cursor));
  return parts.join("");
}

/**
 * Cleans stray whitespace and punctuation spacing left after stripping inline
 * hidden spans (e.g., "wrote on X , that" -> "wrote on X, that").
 */
export function cleanExtractedText(value: string): string {
  return value
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/\(\s+/g, "(")
    .replace(/\s+\)/g, ")")
    .trim();
}
