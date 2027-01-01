import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register(
  "data:text/javascript," +
    encodeURIComponent(`
      import { existsSync } from "node:fs";
      import { fileURLToPath, pathToFileURL } from "node:url";
      import { dirname, resolve as resolvePath } from "node:path";
      export async function resolve(specifier, context, nextResolve) {
        if (specifier.startsWith("./") && !specifier.endsWith(".ts") && context.parentURL?.endsWith(".ts")) {
          const candidate = resolvePath(dirname(fileURLToPath(context.parentURL)), specifier + ".ts");
          if (existsSync(candidate)) {
            return nextResolve(pathToFileURL(candidate).href, context);
          }
        }
        return nextResolve(specifier, context);
      }
    `)
);

const {
  defaultFolderColorKey,
  folderColorKeys,
  folderColors,
  folderSwatches,
  isFolderColorKey,
  pickFolderColorKey,
  resolveFolderColorKey,
} = await import("../src/theme/colors.ts");
const { folderTone } = await import("../src/theme/folderTones.ts");

const EXPECTED_PRESETS = [
  // Row 1 (Warm -> Green -> Teal)
  ["crimson", "#E04856"],
  ["terracotta", "#E87444"],
  ["marigold", "#E5A924"],
  ["olive", "#7D9B38"],
  ["emerald", "#2EA66B"],
  ["teal", "#1E9E9A"],
  // Row 2 (Cool -> Berry -> Earth/Neutral)
  ["cobalt", "#3B82F6"],
  ["indigo", "#5C66E0"],
  ["orchid", "#A655D9"],
  ["rose", "#E45497"],
  ["bronze", "#A67249"],
  ["slate", "#64748B"],
];

const TONE_FIELDS = [
  "card",
  "pocket",
  "border",
  "shadow",
  "iconContainer",
  "icon",
  "backFlap",
  "frontPocket",
  "paper",
  "emblem",
];

function parseHex(hex) {
  const s = hex.replace("#", "");
  return {
    r: Number.parseInt(s.slice(0, 2), 16) / 255,
    g: Number.parseInt(s.slice(2, 4), 16) / 255,
    b: Number.parseInt(s.slice(4, 6), 16) / 255,
  };
}

function luminance(hex) {
  const { r, g, b } = parseHex(hex);
  const linear = (c) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

function contrastRatio(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

test("defines exactly 12 distinct curated folder hue families in 2x6 order", () => {
  assert.equal(folderColorKeys.length, 12);
  assert.deepEqual(
    folderColorKeys.map((key) => [key, folderColors[key].anchor]),
    EXPECTED_PRESETS
  );

  // Zero duplicate anchor hexes
  const uniqueAnchors = new Set(folderColorKeys.map((k) => folderColors[k].anchor));
  assert.equal(uniqueAnchors.size, 12);

  // Picker swatches expose anchor hex directly with legible checkmark ink
  for (const [key, anchor] of EXPECTED_PRESETS) {
    assert.equal(folderSwatches[key].background, anchor);
    assert.equal(
      folderSwatches[key].foreground,
      key === "marigold" ? "#111111" : "#FFFFFF"
    );
  }
  assert.ok(contrastRatio(folderSwatches.marigold.background, folderSwatches.marigold.foreground) >= 7);
});

test("resolves complete Light, Dark, and AMOLED tonal tokens for all 12 presets", () => {
  const modes = [
    { name: "light", scheme: "light", bg: "#FFFFFF", surface: "#F1F2F0", titleInk: "#282431" },
    { name: "dark", scheme: "dark", bg: "#121314", surface: "#1E2023", titleInk: "#ECEEF0" },
    { name: "amoled", scheme: "dark", bg: "#000000", surface: "#111111", titleInk: "#F4F0FA" },
  ];

  for (const mode of modes) {
    const cards = new Set();
    for (const key of folderColorKeys) {
      const tone = folderTone(key, mode.scheme, mode.bg, mode.surface);
      for (const field of TONE_FIELDS) {
        assert.equal(typeof tone[field], "string", `${mode.name}.${key}.${field} must be string`);
        assert.ok(tone[field].trim().length > 0, `${mode.name}.${key}.${field} must be non-empty`);
      }
      assert.match(tone.card, /^#[0-9A-Fa-f]{6}$/);
      assert.match(tone.pocket, /^#[0-9A-Fa-f]{6}$/);
      assert.match(tone.iconContainer, /^#[0-9A-Fa-f]{6}$/);
      assert.match(tone.icon, /^#[0-9A-Fa-f]{6}$/);
      assert.match(tone.border, /^rgba\(/);
      cards.add(tone.card);

      // Strong legibility for folder titles (WCAG AA across all modes)
      // and icon chips (matching the restored original card brightness profile).
      assert.ok(
        contrastRatio(mode.titleInk, tone.pocket) >= 4.5,
        `${mode.name}.${key} title contrast too low`
      );
      assert.ok(
        contrastRatio(tone.icon, tone.iconContainer) >=
          (mode.scheme === "light" ? 4.0 : 1.9),
        `${mode.name}.${key} icon chip contrast too low`
      );
    }
    // Every preset yields a distinct card backplate in each mode
    assert.equal(cards.size, 12, `${mode.name} must produce 12 distinct card backplates`);
  }
});

test("maps legacy saved preset IDs and pastel hex strings without throwing", () => {
  const legacyIdExpected = {
    lavender: "orchid",
    mint: "emerald",
    peach: "terracotta",
    butter: "marigold",
    sky: "cobalt",
    rose: "rose",
    teal: "teal",
    olive: "olive",
    denim: "indigo",
    stone: "slate",
  };

  for (const [legacyId, expected] of Object.entries(legacyIdExpected)) {
    assert.equal(resolveFolderColorKey(legacyId), expected);
    assert.equal(resolveFolderColorKey(legacyId.toUpperCase()), expected);
    assert.equal(isFolderColorKey(expected), true);
  }

  const legacyHexExpected = {
    "#E4DCF3": "orchid",
    "#ddd0f7": "orchid",
    "#D8E8DD": "emerald",
    "#C5EBD4": "emerald",
    "#F3DCD2": "terracotta",
    "#F8D1C0": "terracotta",
    "#F4E7C7": "marigold",
    "#F9E6A6": "marigold",
    "#D8E8F0": "cobalt",
    "#C3E4F7": "cobalt",
    "#F2D3DA": "rose",
    "#CFE5DF": "teal",
    "#DDE2C5": "olive",
    "#C9D4E6": "indigo",
    "#E1DEDA": "slate",
  };

  for (const [hex, expected] of Object.entries(legacyHexExpected)) {
    assert.equal(resolveFolderColorKey(hex), expected);
  }

  // Unknown valid hex falls back to nearest anchor; garbage/empty/null returns null
  assert.equal(resolveFolderColorKey("#FF0000"), "crimson");
  assert.equal(resolveFolderColorKey(null), null);
  assert.equal(resolveFolderColorKey(undefined), null);
  assert.equal(resolveFolderColorKey(""), null);
  assert.equal(resolveFolderColorKey("not-a-color"), null);

  // folderTone never throws for legacy or invalid inputs
  assert.deepEqual(
    folderTone("lavender", "dark", "#000000", "#111111"),
    folderTone("orchid", "dark", "#000000", "#111111")
  );
  assert.deepEqual(
    folderTone("unknown-garbage", "light", "#FFFFFF", "#F1F2F0"),
    folderTone(defaultFolderColorKey, "light", "#FFFFFF", "#F1F2F0")
  );

  // Deterministic fallback picker always returns one of the 12 new keys
  assert.ok(isFolderColorKey(pickFolderColorKey("folder-finance-1")));
});

test("Create and Rename folder modals configure a 2x6 swatch grid", () => {
  const dialogSource = readFileSync(
    new URL("../src/features/folders/components/FolderNameDialog.tsx", import.meta.url),
    "utf8"
  );
  const sheetSource = readFileSync(
    new URL("../src/features/folders/components/FolderNameSheet.tsx", import.meta.url),
    "utf8"
  );
  assert.match(dialogSource, /columns=\{6\}/);
  assert.match(sheetSource, /columns=\{6\}/);
  assert.match(dialogSource, /resolveFolderColorKey/);
});
