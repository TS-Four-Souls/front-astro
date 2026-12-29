/**
 * The card maker's draft (CUSTOM_CARDS_PLAN.md §5): a custom set being edited, and what it turns into. Plain functions,
 * without React or the browser's storage, so that they can be checked on their own:
 * - the draft's shape, and the edits that keep it whole (a card renamed takes its images and the characters that point
 *   at it along, a language removed takes its texts, images and boxes);
 * - the boxes to place on each image (`cardLayout`): one per text region the author sees, then one per number;
 * - the manifest the draft makes (`draftToManifest`): only the fields the card's type has, a copy of the previous box at
 *   each region number the engine skips, the number boxes with their values;
 * - its problems (`validateDraft`): the server's checks on that manifest, and what the manifest can't say (a missing
 *   image, a box not placed yet, an ability the catalogue doesn't read);
 * - a set read from a `.fscards` file, turned back into a draft (`manifestToDraft`).
 * Storage and the archive are in cardMakerDraft.ts.
 */
import type { Bounds, BoxSlot } from "@/components/card-maker/box-editor";
import {
  analyzeAbilities,
  abilityName,
  type AbilitiesAnalysis,
  type EditorKind,
  type SetTag,
  type Tag,
  type TagValues,
} from "@/components/effect-editor/abilities-analysis";
import { cardTextRegions, textRegionCount } from "@/shared/cardTextRegions";
import {
  CUSTOM_CARD_LIMITS,
  CUSTOM_SET_FORMAT_VERSION,
  customCardIdSchema,
  customLanguageSchema,
  customSetIdSchema,
  validateCustomSetManifest,
  type CustomCardType,
  type CustomLanguage,
  type CustomSetIssue,
} from "@/shared/customCards";
import { findEffectTextNumbers } from "@/shared/effectTextNumbers";

const L = CUSTOM_CARD_LIMITS;

/* Names */

export const LANGUAGES: readonly CustomLanguage[] =
  customLanguageSchema.options;
export const LANGUAGE_NAMES: Record<CustomLanguage, string> = {
  en: "English",
  fr: "French",
  es: "Spanish",
  pt: "Portuguese",
};

export const CARD_TYPES: readonly {
  type: CustomCardType;
  label: string;
  about: string;
}[] = [
  { type: "loot", label: "Loot", about: "played from the hand" },
  { type: "treasure", label: "Treasure", about: "an item from the shop" },
  {
    type: "monster",
    label: "Monster deck",
    about: "a monster, a boss, an event or a curse",
  },
  {
    type: "character",
    label: "Character",
    about: "a character players choose, with its starting item",
  },
  {
    type: "eternal",
    label: "Starting item",
    about: "an eternal item a character starts with",
  },
  { type: "room", label: "Room", about: "in a room slot (a landscape card)" },
];

export const SUBTYPES: Partial<
  Record<CustomCardType, readonly { value: string; label: string }[]>
> = {
  treasure: [
    { value: "atreasure", label: "Active" },
    { value: "ptreasure", label: "Passive" },
    { value: "paidtreasure", label: "Paid" },
    { value: "otreasure", label: "One-use" },
    { value: "streasure", label: "Soul" },
  ],
  monster: [
    { value: "bmonster", label: "Basic monster" },
    { value: "cmonster", label: "Cursed monster" },
    { value: "hmonster", label: "Holy monster" },
    { value: "boss", label: "Boss" },
    { value: "epic", label: "Epic boss" },
    { value: "gevent", label: "Good event" },
    { value: "bevent", label: "Bad event" },
    { value: "curse", label: "Curse" },
  ],
};

const ATTACKABLE = ["bmonster", "cmonster", "hmonster", "boss", "epic"];
const EVENTS = ["gevent", "bevent"];

export function typeLabel(card: Pick<DraftCard, "type" | "subtype">): string {
  const sub = SUBTYPES[card.type]?.find((s) => s.value === card.subtype)?.label;
  if (card.type === "treasure")
    return sub ? `Treasure (${sub.toLowerCase()})` : "Treasure";
  if (card.type === "monster") return sub ?? "Monster";
  return CARD_TYPES.find((t) => t.type === card.type)?.label ?? card.type;
}

/* The draft */

export type RewardKey = "soul" | "coin" | "loot" | "treasure";
export const REWARD_KEYS: readonly RewardKey[] = [
  "soul",
  "coin",
  "loot",
  "treasure",
];
/** How a reward is given (the manifest's `Reward`): a number, a roll, one per counter, or to every player. */
export type RewardKind =
  | "number"
  | "roll"
  | "counters"
  | "allNumber"
  | "allRoll";
export interface DraftReward {
  kind: RewardKind;
  /** For "number" and "allNumber"; undefined while the field is empty. */
  value?: number;
}
export interface DraftRewards extends Partial<Record<RewardKey, DraftReward>> {
  /** Shop items the player steals. */
  shopItem?: number;
}
export interface DraftStats {
  healthPoints?: number;
  attackPoints?: number;
  evasionPoints?: number;
}
export interface DraftText {
  name: string;
  quote: string;
}
/** The boxes placed on one image: one per region the author sees, then one per number. Undefined: not placed yet. */
export interface DraftBoxes {
  regions: (Bounds | undefined)[];
  numbers: (Bounds | undefined)[];
}

export interface DraftCard {
  /** Stable while the card is edited, whatever its id. */
  uid: string;
  id: string;
  /** The id follows the English name until it is edited. */
  idFromName: boolean;
  type: CustomCardType;
  /** "" for a type without subtypes. */
  subtype: string;
  /** Kept when the card stops having them (another type, an ability removed): written only when it has them. */
  stats: DraftStats;
  rewards: DraftRewards;
  /** Undefined: the default (1). */
  count?: number;
  minimumPlayers?: number;
  /** A character's starting item: the id of an eternal card of the set. */
  eternalCard?: string;
  tags: TagValues;
  /** The abilities as typed, one per block (empty ones included). */
  abilities: string[];
  i18n: Partial<Record<CustomLanguage, DraftText>>;
  boxes: Partial<Record<CustomLanguage, DraftBoxes>>;
}

export interface DraftImage {
  blob: Blob;
  /** 0 when it can't be read. */
  width: number;
  height: number;
}

export const DRAFT_VERSION = 1;

export interface Draft {
  version: typeof DRAFT_VERSION;
  id: string;
  name: string;
  author: string;
  languages: CustomLanguage[];
  cards: DraftCard[];
  /** By `imageKey(cardId, lang)`. */
  images: Record<string, DraftImage>;
}

export const imageKey = (cardId: string, lang: CustomLanguage) =>
  `${cardId}/${lang}`;

/* Ids */

function randomInts(count: number, below: number): number[] {
  const values = new Uint32Array(count);
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.getRandomValues === "function"
  )
    crypto.getRandomValues(values);
  else
    for (let i = 0; i < count; i++)
      values[i] = Math.floor(Math.random() * 2 ** 32);
  return Array.from(values, (v) => v % below);
}

const ALPHANUMERIC = "abcdefghijklmnopqrstuvwxyz0123456789";

/** A set id that the schema takes: 8 lowercase letters or digits. */
export function randomSetId(): string {
  return randomInts(8, ALPHANUMERIC.length)
    .map((i) => ALPHANUMERIC[i])
    .join("");
}

export function newUid(): string {
  return randomInts(4, 2 ** 32)
    .map((v) => v.toString(36))
    .join("");
}

/** A card id from a name: "Lucky Coin!" → "lucky_coin". */
export function slugify(name: string): string {
  const slug = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40)
    .replace(/_+$/, "");
  return slug === "" ? "card" : slug;
}

/** `base`, or `base_2`, `base_3`… : an id no other card of the set has. */
export function uniqueCardId(
  base: string,
  cards: readonly DraftCard[],
  exceptUid?: string,
): string {
  const taken = new Set(
    cards.filter((c) => c.uid !== exceptUid).map((c) => c.id),
  );
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) {
    const suffix = `_${n}`;
    const id = `${base.slice(0, 40 - suffix.length)}${suffix}`;
    if (!taken.has(id)) return id;
  }
}

/** Why `id` can't be the card's id: not one the schema takes, or another card's. */
export function cardIdProblem(
  id: string,
  cards: readonly DraftCard[],
  uid: string,
): string | undefined {
  const parsed = customCardIdSchema.safeParse(id);
  if (!parsed.success) return parsed.error.issues[0]?.message;
  if (cards.some((c) => c.uid !== uid && c.id === id))
    return `Another card already has the id "${id}".`;
  return undefined;
}

/* New drafts and cards */

/** A new set, in `language` (the page's, at first). */
export function newDraft(language: CustomLanguage = "en"): Draft {
  return {
    version: DRAFT_VERSION,
    id: randomSetId(),
    name: "",
    author: "",
    languages: [language],
    cards: [],
    images: {},
  };
}

export function defaultSubtype(type: CustomCardType): string {
  return SUBTYPES[type]?.[0]?.value ?? "";
}

export function newCard(
  type: CustomCardType,
  cards: readonly DraftCard[],
  subtype = defaultSubtype(type),
): DraftCard {
  return {
    uid: newUid(),
    id: uniqueCardId(`${type}_${cards.length + 1}`, cards),
    idFromName: true,
    type,
    subtype,
    stats: {},
    rewards: {},
    tags: {},
    abilities: [""],
    i18n: {},
    boxes: {},
  };
}

/* What a card has, by its type */

export const isAttackableMonster = (
  card: Pick<DraftCard, "type" | "subtype">,
) => card.type === "monster" && ATTACKABLE.includes(card.subtype);

/** The kind of card the effect editor reads the abilities as. */
export function editorKind(
  card: Pick<DraftCard, "type" | "subtype">,
): EditorKind {
  switch (card.type) {
    case "loot":
      return "loot";
    case "room":
      return "room";
    case "monster":
      return card.subtype === "curse"
        ? "curse"
        : EVENTS.includes(card.subtype)
          ? "event"
          : "monster";
    default:
      return "item";
  }
}

const TAGS_OF = {
  starting: ["guppy"],
  treasure: ["guppy", "eternal"],
  loot: ["trinket", "ambush", "guppy", "eternal"],
  monster: ["eternal", "indomitable"],
  event: ["eternal"],
  none: [],
} as const satisfies Record<string, readonly Tag[]>;

/**
 * The tags a card of this type can have (customCards.ts): a character or a starting item can be a guppy, but is never
 * "eternal" (a starting item is eternal by its type); only a monster that can be attacked is indomitable.
 */
export function allowedTags(
  card: Pick<DraftCard, "type" | "subtype">,
): readonly Tag[] {
  switch (card.type) {
    case "character":
    case "eternal":
      return TAGS_OF.starting;
    case "treasure":
      return TAGS_OF.treasure;
    case "loot":
      return TAGS_OF.loot;
    case "monster":
      return isAttackableMonster(card)
        ? TAGS_OF.monster
        : EVENTS.includes(card.subtype)
          ? TAGS_OF.event
          : TAGS_OF.none;
    case "room":
      return TAGS_OF.none;
  }
}

const sameLine = (line: string, text: string) =>
  line
    .trim()
    .toLowerCase()
    .replace(/\s*\.$/, "") === text;
const AMBUSH_LINE = /^\s*ambush\s*\.?\s*$/i;

export interface CardFieldSet {
  subtypes?: readonly { value: string; label: string }[];
  /** "character": HP and attack; "monster": HP, attack and evasion. */
  stats: "none" | "character" | "monster";
  rewards: boolean;
  eternalCard: boolean;
  /** Why the card has stats, when it isn't by its type. */
  statsWhy?: string;
}

/** The fields a card has, by its type and abilities (customCards.ts): only these are shown and written. */
export function cardFieldSet(
  card: Pick<DraftCard, "type" | "subtype">,
  effectOutcome: readonly string[],
): CardFieldSet {
  const subtypes = SUBTYPES[card.type];
  switch (card.type) {
    case "character":
      return { stats: "character", rewards: false, eternalCard: true };
    case "eternal":
      return { stats: "none", rewards: false, eternalCard: false };
    case "treasure":
    case "room": {
      const what = card.type === "treasure" ? "item" : "room";
      const attackable = effectOutcome.some((line) =>
        sameLine(line, `this ${what} can be attacked`),
      );
      return attackable
        ? {
            subtypes,
            stats: "monster",
            rewards: true,
            eternalCard: false,
            statsWhy: `"This ${what} can be attacked.": it is attacked as a monster is.`,
          }
        : { subtypes, stats: "none", rewards: false, eternalCard: false };
    }
    case "loot":
      return effectOutcome.some((line) => AMBUSH_LINE.test(line))
        ? {
            stats: "monster",
            rewards: true,
            eternalCard: false,
            statsWhy: '"Ambush": those of the monster it becomes.',
          }
        : { stats: "none", rewards: false, eternalCard: false };
    case "monster":
      return isAttackableMonster(card)
        ? { subtypes, stats: "monster", rewards: true, eternalCard: false }
        : { subtypes, stats: "none", rewards: false, eternalCard: false };
  }
}

/* Abilities and boxes */

export interface CardLayout {
  /** The text regions the author places a box for, in order: the engine's region number, and what it is for. */
  regions: { region: number; label: string }[];
  /** The engine's count of regions: the manifest has that many boxes, skipped region numbers included. */
  regionCount: number;
  /** Every number in the abilities, in reading order. */
  numbers: { value: number; label: string }[];
  /** What the box editor places: the regions, then the numbers. */
  slots: BoxSlot[];
  /** The abilities can't be cut into regions (a line break the engine doesn't read). */
  error?: string;
}

const oneLine = (text: string) => text.replace(/\s*\n\s*/g, " ").trim();

/**
 * The boxes a card needs on each image (cardTextRegions, findEffectTextNumbers). A "roll-" ability has one region per
 * result line (region `startIndex + k` is line `k + 1`), a "choose one-" ability one per option; the region number after
 * a roll is skipped, and the author never sees it.
 */
export function cardLayout(effectOutcome: readonly string[]): CardLayout {
  const cut = cardTextRegions(effectOutcome);
  const regions: CardLayout["regions"] = [];
  let regionCount = 0;
  let error: string | undefined;
  if ("error" in cut) error = cut.error;
  else {
    cut.ranges.forEach((ranges, ability) => {
      const lines = (effectOutcome[ability] ?? "").split("\n");
      for (const range of ranges)
        for (
          let region = range.startIndex;
          region <= range.endIndex;
          region++
        ) {
          const label =
            range.startIndex === range.endIndex
              ? range.description
              : (lines[region - range.startIndex + 1] ?? range.description);
          regions.push({ region, label: oneLine(label) });
        }
    });
    regionCount = textRegionCount(cut.ranges);
  }
  const numbers = findEffectTextNumbers(effectOutcome).map((n) => {
    const before = oneLine(n.textThroughNumber);
    return {
      value: n.value,
      label: `"${n.sourceText}" in "${before.length > 40 ? `…${before.slice(-40)}` : before}"`,
    };
  });
  const slots: BoxSlot[] = [
    ...regions.map(
      (r, i): BoxSlot => ({
        key: `region-${i}`,
        kind: "region",
        label: r.label,
      }),
    ),
    ...numbers.map(
      (n, i): BoxSlot => ({
        key: `number-${i}`,
        kind: "number",
        label: n.label,
        value: n.value,
      }),
    ),
  ];
  return { regions, regionCount, numbers, slots, error };
}

export interface CardReading {
  analysis: AbilitiesAnalysis;
  layout: CardLayout;
  fields: CardFieldSet;
}

const readings = new WeakMap<DraftCard, CardReading>();

/** The card's abilities read for its type, the boxes they need and the fields it has. Kept per card object. */
export function readCard(card: DraftCard): CardReading {
  let reading = readings.get(card);
  if (reading === undefined) {
    const analysis = analyzeAbilities(
      editorKind(card),
      card.tags,
      card.abilities,
      allowedTags(card),
    );
    reading = {
      analysis,
      layout: cardLayout(analysis.effectOutcome),
      fields: cardFieldSet(card, analysis.effectOutcome),
    };
    readings.set(card, reading);
  }
  return reading;
}

/** The boxes of one image, one per slot, in the box editor's order. */
export function slotBoxes(
  card: DraftCard,
  lang: CustomLanguage,
  layout: CardLayout,
): (Bounds | undefined)[] {
  const stored = card.boxes[lang];
  return [
    ...layout.regions.map((_, i) => stored?.regions[i]),
    ...layout.numbers.map((_, i) => stored?.numbers[i]),
  ];
}

/** The card with the box editor's boxes (one per slot) for one image. */
export function withSlotBoxes(
  card: DraftCard,
  lang: CustomLanguage,
  layout: CardLayout,
  boxes: readonly (Bounds | undefined)[],
): DraftCard {
  const n = layout.regions.length;
  return {
    ...card,
    boxes: {
      ...card.boxes,
      [lang]: {
        regions: boxes.slice(0, n),
        numbers: boxes.slice(n, n + layout.numbers.length),
      },
    },
  };
}

/** How many of an image's boxes are placed, of how many. */
export function placedBoxes(
  card: DraftCard,
  lang: CustomLanguage,
  layout: CardLayout,
) {
  const boxes = slotBoxes(card, lang, layout);
  const regions = boxes.slice(0, layout.regions.length);
  const numbers = boxes.slice(layout.regions.length);
  return {
    regions: regions.filter(Boolean).length,
    regionTotal: regions.length,
    numbers: numbers.filter(Boolean).length,
    numberTotal: numbers.length,
  };
}

/* The manifest */

/** Where a box isn't placed yet: the problems say so, and the export waits for it. */
const UNPLACED: Bounds = { top: 0, bottom: 0, left: 0, right: 0 };
const round = (x: number) => Math.round(x * 10000) / 10000;
const bounds = (b: Bounds | undefined): Bounds =>
  b === undefined
    ? { ...UNPLACED }
    : {
        top: round(b.top),
        bottom: round(b.bottom),
        left: round(b.left),
        right: round(b.right),
      };

/** The region boxes of one image, one per region number: a skipped one is a copy of the previous box (or the next). */
export function manifestBoxes(
  card: DraftCard,
  lang: CustomLanguage,
  layout: CardLayout,
): Bounds[] {
  const stored = card.boxes[lang]?.regions ?? [];
  const byRegion = new Map(layout.regions.map((r, i) => [r.region, stored[i]]));
  const placed: (Bounds | undefined)[] = [];
  for (let region = 0; region < layout.regionCount; region++)
    placed.push(byRegion.get(region));
  return placed.map((box, region) => {
    if (byRegion.has(region)) return bounds(box);
    const previous = region > 0 ? placed[region - 1] : undefined;
    const next = placed
      .slice(region + 1)
      .find((b, k) => byRegion.has(region + 1 + k) && b !== undefined);
    return bounds(previous ?? next);
  });
}

function manifestReward(reward: DraftReward | undefined): unknown {
  if (reward === undefined) return undefined;
  // An empty number is written as null: the schema says what a reward must be.
  const value = reward.value ?? null;
  switch (reward.kind) {
    case "number":
      return value;
    case "roll":
      return "roll";
    case "counters":
      return "counters";
    case "allNumber":
      return { all: true, count: value };
    case "allRoll":
      return { all: true, count: "roll" };
  }
}

const defined = <T extends object>(object: T): Partial<T> =>
  Object.fromEntries(
    Object.entries(object).filter(([, v]) => v !== undefined),
  ) as Partial<T>;

/** A card as the manifest has it: only the fields its type has (cardFieldSet), and the declared languages. */
export function cardToManifest(
  card: DraftCard,
  languages: readonly CustomLanguage[],
): Record<string, unknown> {
  const { analysis, layout, fields } = readCard(card);
  const { effectOutcome, ...tags } = analysis.fields;
  const stats =
    fields.stats === "none"
      ? undefined
      : defined({
          healthPoints: card.stats.healthPoints,
          attackPoints: card.stats.attackPoints,
          evasionPoints:
            fields.stats === "monster" ? card.stats.evasionPoints : undefined,
        });
  const rewards = fields.rewards
    ? defined({
        ...Object.fromEntries(
          REWARD_KEYS.map((key) => [key, manifestReward(card.rewards[key])]),
        ),
        shopItem: card.rewards.shopItem,
      })
    : undefined;
  const numberBoxes =
    layout.numbers.length > 0
      ? Object.fromEntries(
          languages.map((lang) => [
            lang,
            layout.numbers.map((n, i) => ({
              ...bounds(card.boxes[lang]?.numbers[i]),
              type: "effect",
              value: n.value,
            })),
          ]),
        )
      : undefined;
  return defined({
    id: card.id,
    type: card.type,
    subtype: fields.subtypes ? card.subtype : undefined,
    stats,
    rewards: rewards && Object.keys(rewards).length > 0 ? rewards : undefined,
    effectOutcome,
    boxes: Object.fromEntries(
      languages.map((lang) => [lang, manifestBoxes(card, lang, layout)]),
    ),
    numberBoxes,
    i18n: Object.fromEntries(
      languages.map((lang) => {
        const text = card.i18n[lang];
        const quote = text?.quote.trim();
        return [
          lang,
          defined({
            name: text?.name.trim() ?? "",
            quote: quote ? quote : undefined,
          }),
        ];
      }),
    ),
    count: card.count,
    minimumPlayers: card.minimumPlayers,
    eternalCard: fields.eternalCard ? card.eternalCard : undefined,
    ...tags,
  });
}

/** The set's languages, English first, each once. */
/** The set's languages: its main one first (shown when a player's language is missing), then the others in order. */
export function orderedLanguages(
  languages: readonly string[],
): CustomLanguage[] {
  const known = LANGUAGES.filter((lang) => languages.includes(lang));
  const main =
    LANGUAGES.find((lang) => lang === languages.find((l) => known.includes(l as CustomLanguage))) ?? "en";
  return [main, ...known.filter((lang) => lang !== main)];
}

/** The set's main language: its first. */
export function mainLanguage(draft: Pick<Draft, "languages">): CustomLanguage {
  return orderedLanguages(draft.languages)[0]!;
}

/** A card's name in the set's main language, or its id. */
export function draftCardName(card: DraftCard, draft: Pick<Draft, "languages">): string {
  return card.i18n[mainLanguage(draft)]?.name.trim() || card.id;
}

/** Makes a declared language the set's main one. */
export function setMainLanguage(draft: Draft, lang: CustomLanguage): Draft {
  if (!draft.languages.includes(lang)) return draft;
  return { ...draft, languages: orderedLanguages([lang, ...draft.languages]) };
}

/** The manifest the draft makes, not checked yet (validateDraft checks it). */
export function draftToManifest(draft: Draft): Record<string, unknown> {
  const languages = orderedLanguages(draft.languages);
  const author = draft.author.trim();
  return defined({
    formatVersion: CUSTOM_SET_FORMAT_VERSION,
    id: draft.id,
    name: draft.name.trim(),
    author: author === "" ? undefined : author,
    languages,
    cards: draft.cards.map((card) => cardToManifest(card, languages)),
  });
}

/* Images */

export const IMAGE_MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
};
const MB = 1024 * 1024;

export function orientationOf(
  card: Pick<DraftCard, "type">,
): "portrait" | "landscape" {
  return card.type === "room" ? "landscape" : "portrait";
}

/** The server's message for an image of this size on a card of this orientation (customSetImages.ts), if it refuses it. */
export function imageSizeProblem(
  width: number,
  height: number,
  orientation: "portrait" | "landscape",
): string | undefined {
  if (!width || !height) return "Not a readable image.";
  if (width < L.image.minWidth || width > L.image.maxWidth)
    return `The image is ${width} px wide: it must be between ${L.image.minWidth} and ${L.image.maxWidth} px.`;
  const expected =
    orientation === "portrait"
      ? L.image.portraitRatio
      : 1 / L.image.portraitRatio;
  if (Math.abs(width / height - expected) / expected > L.image.ratioTolerance)
    return `The image is ${width}×${height}: a ${orientation} card has the shape of an official card (${orientation === "portrait" ? "962×1312" : "1312×962"}).`;
  return undefined;
}

export function imageFileSizeProblem(bytes: number): string | undefined {
  return bytes > L.image.maxBytes
    ? `The image is ${(bytes / MB).toFixed(1)} MB: an image has at most ${L.image.maxBytes / MB} MB.`
    : undefined;
}

/** An animated PNG ("acTL" before the image data) or WebP (the animation flag of "VP8X"): the server refuses them. */
export function isAnimatedImage(bytes: Uint8Array): boolean {
  const ascii = (at: number, text: string) =>
    [...text].every((c, i) => bytes[at + i] === c.charCodeAt(0));
  if (ascii(12, "VP8X")) return ((bytes[20] ?? 0) & 0x02) !== 0;
  if (bytes[0] === 0x89 && ascii(1, "PNG")) {
    // Chunks: length (4), type (4), data, CRC (4).
    for (let at = 8; at + 8 <= bytes.length; ) {
      const length =
        ((bytes[at]! << 24) |
          (bytes[at + 1]! << 16) |
          (bytes[at + 2]! << 8) |
          bytes[at + 3]!) >>>
        0;
      if (ascii(at + 4, "acTL")) return true;
      if (ascii(at + 4, "IDAT")) return false;
      at += 12 + length;
    }
  }
  return false;
}

/** What is wrong with a kept image on a card of this orientation (its size, its shape). */
export function imageProblem(
  image: DraftImage,
  orientation: "portrait" | "landscape",
): string | undefined {
  return (
    imageFileSizeProblem(image.blob.size) ??
    imageSizeProblem(image.width, image.height, orientation)
  );
}

/* Problems */

/** A problem of the draft, as the server would say it, with where it is (`path`, as in the manifest). */
export interface DraftIssue extends CustomSetIssue {
  /** The abilities editor says it too (under the ability, or with the card's issues). */
  inEditor?: boolean;
}

const plural = (n: number, word: string) =>
  `${n} ${word}${n === 1 ? "" : "es"}`;

/** What the manifest alone can't say: images, boxes not placed yet, abilities the catalogue doesn't read. */
export function draftProblems(draft: Draft): DraftIssue[] {
  const issues: DraftIssue[] = [];
  const languages = orderedLanguages(draft.languages);
  for (const card of draft.cards) {
    const issue = (path: string, message: string, inEditor?: boolean) =>
      issues.push({
        cardId: card.id,
        path,
        message,
        ...(inEditor ? { inEditor } : {}),
      });
    const { analysis, layout } = readCard(card);
    analysis.written.forEach((ability, i) => {
      const best = ability.reading.readings[0];
      if (best === undefined)
        issue(
          `effectOutcome.${i}`,
          `${abilityName(ability.index)} isn't written from the catalogue: the game can't run it.`,
          true,
        );
      else if (best.issues.length > 0)
        for (const message of new Set(best.issues.map((x) => x.message)))
          issue(
            `effectOutcome.${i}`,
            `${abilityName(ability.index)}: ${message}`,
            true,
          );
    });
    // validateCard; the tags' rules are the schema's, said by it.
    for (const cardIssue of analysis.cardIssues)
      if (typeof cardIssue.path[0] === "number") {
        const at = analysis.written[cardIssue.path[0]];
        issue(
          `effectOutcome.${cardIssue.path[0]}`,
          `${at ? `${abilityName(at.index)}: ` : ""}${cardIssue.message}`,
          true,
        );
      }
    if (layout.error)
      issue(
        "effectOutcome",
        'An ability has a line break the game doesn\'t read: only "roll-" and "choose one-" abilities have one line per result or option.',
      );

    for (const lang of languages) {
      const image = draft.images[imageKey(card.id, lang)];
      const name = LANGUAGE_NAMES[lang];
      if (image === undefined) {
        issue(`images.${lang}`, `Missing the ${name} image.`);
        continue; // Its boxes are placed on it.
      }
      const problem = imageProblem(image, orientationOf(card));
      if (problem) issue(`images.${lang}`, `${name} image: ${problem}`);
      const placed = placedBoxes(card, lang, layout);
      if (placed.regions < placed.regionTotal)
        issue(
          `boxes.${lang}`,
          `${plural(placed.regionTotal - placed.regions, "ability box")} not placed on the ${name} image yet.`,
        );
      if (placed.numbers < placed.numberTotal)
        issue(
          `numberBoxes.${lang}`,
          `${plural(placed.numberTotal - placed.numbers, "number box")} not placed on the ${name} image yet.`,
        );
    }
  }
  return issues;
}

/** The draft's manifest and all its problems: the draft's own, then the server's checks on the manifest. */
export function validateDraft(draft: Draft): {
  manifest: Record<string, unknown>;
  issues: DraftIssue[];
} {
  const manifest = draftToManifest(draft);
  const validated = validateCustomSetManifest(manifest);
  const issues = [
    ...draftProblems(draft),
    ...(validated.success ? [] : validated.issues),
  ];
  return { manifest, issues };
}

/** Issues on a field: at `path` or inside it ("stats" has "stats.healthPoints"). */
export const issuesAt = <T extends CustomSetIssue>(
  issues: readonly T[],
  path: string,
): T[] =>
  issues.filter(
    (issue) => issue.path === path || issue.path.startsWith(`${path}.`),
  );

/* Edits */

export function updateCard(
  draft: Draft,
  uid: string,
  update: (card: DraftCard) => DraftCard,
): Draft {
  return {
    ...draft,
    cards: draft.cards.map((card) => (card.uid === uid ? update(card) : card)),
  };
}

/** Another type: its first subtype, and the tags it can't have dropped. Its other fields are kept, written if it has them. */
export function withType(
  card: DraftCard,
  type: CustomCardType,
  subtype = card.type === type ? card.subtype : defaultSubtype(type),
): DraftCard {
  const next = { ...card, type, subtype };
  const allowed = allowedTags(next);
  const tags = Object.fromEntries(
    Object.entries(card.tags).filter(([tag]) => allowed.includes(tag as Tag)),
  ) as TagValues;
  return { ...next, tags };
}

/** The card with another id (already checked by cardIdProblem): its images follow, and the characters that start with it. */
export function renameCard(draft: Draft, uid: string, id: string): Draft {
  const card = draft.cards.find((c) => c.uid === uid);
  if (card === undefined || card.id === id) return draft;
  const old = card.id;
  const images = { ...draft.images };
  for (const lang of LANGUAGES) {
    const image = images[imageKey(old, lang)];
    delete images[imageKey(old, lang)];
    if (image) images[imageKey(id, lang)] = image;
  }
  return {
    ...draft,
    images,
    cards: draft.cards.map((c) =>
      c.uid === uid
        ? { ...c, id }
        : c.type === "character" && c.eternalCard === old
          ? { ...c, eternalCard: id }
          : c,
    ),
  };
}

/** The id a card's English name suggests, unique in the set. */
export function idFromName(
  draft: Draft,
  card: DraftCard,
  name: string,
): string {
  return name.trim() === ""
    ? card.id
    : uniqueCardId(slugify(name), draft.cards, card.uid);
}

/** A copy of the card, right after it, with a new id, its images and boxes. */
export function duplicateCard(
  draft: Draft,
  uid: string,
): { draft: Draft; uid?: string } {
  const index = draft.cards.findIndex((c) => c.uid === uid);
  const card = draft.cards[index];
  if (card === undefined) return { draft };
  const id = uniqueCardId(`${card.id.slice(0, 35)}_copy`, draft.cards);
  // Its boxes and texts are its own, not shared with the original's.
  const copy: DraftCard = {
    ...structuredClone(card),
    uid: newUid(),
    id,
    idFromName: false,
  };
  const images = { ...draft.images };
  for (const lang of LANGUAGES) {
    const image = draft.images[imageKey(card.id, lang)];
    if (image) images[imageKey(id, lang)] = image;
  }
  const cards = [
    ...draft.cards.slice(0, index + 1),
    copy,
    ...draft.cards.slice(index + 1),
  ];
  return { draft: { ...draft, cards, images }, uid: copy.uid };
}

/** The set without the card, its images, and the characters that started with it. */
export function deleteCard(draft: Draft, uid: string): Draft {
  const card = draft.cards.find((c) => c.uid === uid);
  if (card === undefined) return draft;
  const images = { ...draft.images };
  for (const lang of LANGUAGES) delete images[imageKey(card.id, lang)];
  return {
    ...draft,
    images,
    cards: draft.cards
      .filter((c) => c.uid !== uid)
      .map((c) =>
        c.type === "character" && c.eternalCard === card.id
          ? { ...c, eternalCard: undefined }
          : c,
      ),
  };
}

/** Whether removing the language would delete something: a name, a quote, an image or a box. */
export function languageHasData(draft: Draft, lang: CustomLanguage): boolean {
  return draft.cards.some((card) => {
    const text = card.i18n[lang];
    const boxes = card.boxes[lang];
    return (
      (text !== undefined &&
        (text.name.trim() !== "" || text.quote.trim() !== "")) ||
      draft.images[imageKey(card.id, lang)] !== undefined ||
      (boxes !== undefined &&
        [...boxes.regions, ...boxes.numbers].some(Boolean))
    );
  });
}

export function addLanguage(draft: Draft, lang: CustomLanguage): Draft {
  return { ...draft, languages: orderedLanguages([...draft.languages, lang]) };
}

/** The set without the language, and every card without its names, images and boxes in it. A set keeps one language at least. */
export function removeLanguage(draft: Draft, lang: CustomLanguage): Draft {
  if (draft.languages.length <= 1 || !draft.languages.includes(lang)) return draft;
  const images = { ...draft.images };
  for (const card of draft.cards) delete images[imageKey(card.id, lang)];
  const without = <T>(record: Partial<Record<CustomLanguage, T>>) => {
    const copy = { ...record };
    delete copy[lang];
    return copy;
  };
  return {
    ...draft,
    languages: draft.languages.filter((l) => l !== lang),
    images,
    cards: draft.cards.map((card) => ({
      ...card,
      i18n: without(card.i18n),
      boxes: without(card.boxes),
    })),
  };
}

/* A set read from a file */

export interface ImportedImage {
  cardId: string;
  lang: CustomLanguage;
  blob: Blob;
  width: number;
  height: number;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const asString = (value: unknown) => (typeof value === "string" ? value : "");
const asNumber = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;
const fraction = (value: unknown) =>
  typeof value === "number" && value >= 0 && value <= 1;

function asBounds(value: unknown): Bounds | undefined {
  if (
    !isObject(value) ||
    !fraction(value.top) ||
    !fraction(value.bottom) ||
    !fraction(value.left) ||
    !fraction(value.right)
  )
    return undefined;
  const b = value as unknown as Bounds;
  return b.top + b.bottom < 1 && b.left + b.right < 1
    ? { top: b.top, bottom: b.bottom, left: b.left, right: b.right }
    : undefined;
}

function asReward(value: unknown): DraftReward | undefined {
  if (typeof value === "number") return { kind: "number", value };
  if (value === "roll") return { kind: "roll" };
  if (value === "counters") return { kind: "counters" };
  if (isObject(value) && value.all === true)
    return value.count === "roll"
      ? { kind: "allRoll" }
      : { kind: "allNumber", value: asNumber(value.count) };
  return undefined;
}

const TYPES = CARD_TYPES.map((t) => t.type);

/**
 * A draft from a set's manifest (checked or not: readCustomSetArchiveForEditing opens sets with errors) and its images.
 * What can't be kept is left out, and said in `notes`: a card id that isn't one, or is another card's, gets a new one.
 * Boxes are put back on the regions the author sees (a skipped region's copy is dropped).
 */
export function manifestToDraft(
  json: unknown,
  images: readonly ImportedImage[],
): { draft: Draft; notes: CustomSetIssue[] } {
  const notes: CustomSetIssue[] = [];
  const set = isObject(json) ? json : {};
  const languages = orderedLanguages(
    Array.isArray(set.languages)
      ? set.languages.filter((l): l is string => typeof l === "string")
      : [],
  );
  const id = asString(set.id);
  const draft: Draft = {
    version: DRAFT_VERSION,
    id: customSetIdSchema.safeParse(id).success ? id : randomSetId(),
    name: asString(set.name),
    author: asString(set.author),
    languages,
    cards: [],
    images: {},
  };
  if (draft.id !== id)
    notes.push({
      path: "id",
      message: `The set id "${id}" isn't one the game takes: the set has a new one, "${draft.id}".`,
    });

  /** Each image goes to the first card with its id in the file. */
  const fileIds = new Map<string, string>();
  const rawCards = (Array.isArray(set.cards) ? set.cards : []).slice(
    0,
    L.cardsPerSet,
  );
  for (const [index, value] of rawCards.entries()) {
    const raw = isObject(value) ? value : {};
    const type = TYPES.find((t) => t === raw.type) ?? "loot";
    const rawId = asString(raw.id);
    const subtype = SUBTYPES[type]?.some((s) => s.value === raw.subtype)
      ? asString(raw.subtype)
      : defaultSubtype(type);
    const i18n: DraftCard["i18n"] = {};
    const rawText = isObject(raw.i18n) ? raw.i18n : {};
    for (const lang of languages) {
      const text = isObject(rawText[lang]) ? rawText[lang] : {};
      i18n[lang] = { name: asString(text.name), quote: asString(text.quote) };
    }
    const effectOutcome = Array.isArray(raw.effectOutcome)
      ? raw.effectOutcome.filter((l): l is string => typeof l === "string")
      : [];
    const stats = isObject(raw.stats) ? raw.stats : {};
    const rewards = isObject(raw.rewards) ? raw.rewards : {};
    const tags: TagValues = {};
    for (const tag of [
      "trinket",
      "guppy",
      "eternal",
      "indomitable",
    ] as const satisfies readonly SetTag[])
      if (raw[tag] === true) tags[tag] = true;

    const valid = customCardIdSchema.safeParse(rawId).success;
    const cardId = uniqueCardId(
      valid ? rawId : slugify(i18n[languages[0]!]?.name || rawId || `card ${index + 1}`),
      draft.cards,
    );
    if (cardId !== rawId)
      notes.push({
        cardId,
        path: "id",
        message: valid
          ? `Two cards had the id "${rawId}": this one is now "${cardId}".`
          : `The card id "${rawId}" isn't one the game takes: it is now "${cardId}".`,
      });
    if (rawId !== "" && !fileIds.has(rawId)) fileIds.set(rawId, cardId);

    const card: DraftCard = {
      uid: newUid(),
      id: cardId,
      idFromName: false,
      type,
      subtype,
      stats: defined({
        healthPoints: asNumber(stats.healthPoints),
        attackPoints: asNumber(stats.attackPoints),
        evasionPoints: asNumber(stats.evasionPoints),
      }),
      rewards: defined({
        ...Object.fromEntries(
          REWARD_KEYS.map((key) => [key, asReward(rewards[key])]),
        ),
        shopItem: asNumber(rewards.shopItem),
      }),
      count: asNumber(raw.count),
      minimumPlayers: asNumber(raw.minimumPlayers),
      eternalCard:
        typeof raw.eternalCard === "string" ? raw.eternalCard : undefined,
      tags,
      abilities: effectOutcome.length > 0 ? effectOutcome : [""],
      i18n,
      boxes: {},
    };
    // The boxes, by the regions and numbers of the abilities as the editor writes them.
    const { layout } = readCard(card);
    const rawBoxes = isObject(raw.boxes) ? raw.boxes : {};
    const rawNumbers = isObject(raw.numberBoxes) ? raw.numberBoxes : {};
    for (const lang of languages) {
      const regionBoxes = Array.isArray(rawBoxes[lang])
        ? (rawBoxes[lang] as unknown[])
        : [];
      const numberBoxes = Array.isArray(rawNumbers[lang])
        ? (rawNumbers[lang] as unknown[])
        : [];
      card.boxes[lang] = {
        regions: layout.regions.map((r) => asBounds(regionBoxes[r.region])),
        numbers: layout.numbers.map((_, i) => asBounds(numberBoxes[i])),
      };
    }
    draft.cards.push(card);
  }
  // Characters point at their starting item by its id in the file.
  for (const card of draft.cards)
    if (card.eternalCard !== undefined)
      card.eternalCard = fileIds.get(card.eternalCard) ?? card.eternalCard;
  if (Array.isArray(set.cards) && set.cards.length > L.cardsPerSet)
    notes.push({
      path: "cards",
      message: `The file has ${set.cards.length} cards: only the first ${L.cardsPerSet} were opened.`,
    });

  for (const image of images) {
    const cardId = fileIds.get(image.cardId);
    if (cardId === undefined || !languages.includes(image.lang)) continue;
    draft.images[imageKey(cardId, image.lang)] = {
      blob: image.blob,
      width: image.width,
      height: image.height,
    };
  }
  return { draft, notes };
}

/** A draft as stored (cardMakerDraft.ts), if it has the shape this version writes. */
export function isDraft(value: unknown): value is Draft {
  return (
    isObject(value) &&
    value.version === DRAFT_VERSION &&
    typeof value.id === "string" &&
    typeof value.name === "string" &&
    typeof value.author === "string" &&
    Array.isArray(value.languages) &&
    Array.isArray(value.cards) &&
    value.cards.every(
      (c) =>
        isObject(c) &&
        typeof c.uid === "string" &&
        typeof c.id === "string" &&
        Array.isArray(c.abilities),
    ) &&
    isObject(value.images)
  );
}
