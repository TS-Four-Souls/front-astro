/**
 * What a card's abilities and tags read as (CUSTOM_CARDS_PLAN.md §4.5): the effect editor's logic, without React, so
 * that the effect editor page, the card maker and its checks (utils/cardMaker.ts) read abilities the same way.
 */
import {
  validateCard,
  type AbilityNode,
  type CardKind,
  type CatalogueIssue,
} from "@/shared/effectCatalogue";
import {
  readAbility,
  stopHint,
  type AbilityReading,
} from "@/shared/effectEditor";

/** The kinds of card the abilities are written for: a trinket is a loot card with its tag. */
export type EditorKind = Exclude<CardKind, "trinket">;

export type Tag = "trinket" | "ambush" | "guppy" | "eternal" | "indomitable";
/** "Ambush" is an ability, the others are fields of the card. */
export type SetTag = Exclude<Tag, "ambush">;
export type TagValues = Partial<Record<SetTag, boolean>>;

export interface TagInfo {
  tag: Tag;
  label: string;
  kinds: EditorKind[];
  about: string;
}

/** The tags of a custom card (customCards.ts), on the kinds of card that have them. */
export const TAGS: readonly TagInfo[] = [
  {
    tag: "trinket",
    label: "Trinket",
    kinds: ["loot"],
    about:
      "Played, it stays in play as an item: its abilities are lasting abilities or triggers.",
  },
  {
    tag: "ambush",
    label: "Ambush",
    kinds: ["loot"],
    about:
      "Played, it goes into a monster slot not being attacked as a monster, which the active player must attack. The card also needs HP, attack and evasion, and its rewards.",
  },
  {
    tag: "guppy",
    label: "Guppy",
    kinds: ["item", "loot"],
    about:
      "Counts for the Soul of Guppy (2 guppy items; a guppy character counts) and for the effects that look for a guppy item.",
  },
  {
    tag: "eternal",
    label: "Eternal",
    kinds: ["item", "loot", "monster", "event"],
    about:
      "Effects about non-eternal items (destroy, steal, swap, reroll…) can't pick it. A loot card is eternal as a trinket or once it becomes an item, an event once it becomes an item, a monster once it becomes an item when it dies. A character's starting item is eternal by its type.",
  },
  {
    tag: "indomitable",
    label: "Indomitable",
    kinds: ["monster"],
    about: "Never covers a monster: it goes into a new monster slot.",
  },
];

/** "Ambush" is written as an ability of its own, as on official cards: the tag adds it or takes it away. */
export const AMBUSH = "Ambush";
export const isAmbush = (tree: AbilityNode | undefined) =>
  tree?.kind === "play" &&
  tree.effect.kind === "leaf" &&
  tree.effect.id === "ambush";
const BECOMES_ITEM = /\bbecomes an item\b/i;

/* Readings are kept: the same text is read again at each render, and for every card of a set by the card maker. */

const MAX_CACHED = 4000;
const readings = new Map<string, AbilityReading>();
const hints = new Map<string, string | undefined>();

function cached<T>(cache: Map<string, T>, key: string, make: () => T): T {
  if (cache.has(key)) return cache.get(key) as T;
  if (cache.size >= MAX_CACHED) cache.clear();
  const value = make();
  cache.set(key, value);
  return value;
}

/** readAbility, kept: its result is never changed. */
export const readAbilityCached = (
  text: string,
  kind: CardKind,
): AbilityReading =>
  cached(readings, `${kind}\u0000${text}`, () => readAbility(text, kind));

const stopHintCached = (text: string, kind: CardKind, stop: number) =>
  cached(hints, `${kind}\u0000${stop}\u0000${text}`, () =>
    stopHint(text, kind, stop),
  );

const isEntersAsItem = (text: string) =>
  readAbilityCached(text, "event").readings[0]?.tree.kind === "entersAsItem";

/** A block that has text, with its place among all the blocks (the messages name it by that place). */
export interface WrittenAbility {
  text: string;
  reading: AbilityReading;
  index: number;
}

/** The card's fields the abilities and tags give: its tags and its abilities, as written on cards. */
export interface AbilityFields {
  trinket?: true;
  guppy?: true;
  eternal?: true;
  indomitable?: true;
  effectOutcome: string[];
}

export interface AbilitiesAnalysis {
  kind: EditorKind;
  /** The kind of card the catalogue reads the abilities for. */
  cardKind: CardKind;
  trinket: boolean;
  /** The tags offered on this card. */
  offered: TagInfo[];
  /** The kind each block is read as: an event that "enters play as an item" has its other abilities read as an item's. */
  kinds: CardKind[];
  readings: AbilityReading[];
  /** Each block as written on cards, where it reads: its first reading's text ("Ambush" as official cards write it). */
  wordings: (string | undefined)[];
  /** Why a text stops being read, where it does: what it needs first, or what could go on there. */
  hints: (string | undefined)[];
  ambush: boolean;
  on: (tag: Tag) => boolean;
  /** Why a tag can't be set with the others. */
  blocked: (tag: Tag) => string | undefined;
  /** Can't be set now: still focusable, so that its reason can be reached. */
  stuck: (tag: Tag) => boolean;
  written: WrittenAbility[];
  /** Every block with text reads as a valid tree. */
  valid: boolean;
  trees: AbilityNode[];
  /** The abilities as written on cards (the card wording where they read, as typed otherwise). */
  effectOutcome: string[];
  /** The tags' rules (customCards.ts), as the server checks them. */
  tagIssues: string[];
  /** validateCard across the abilities, then the tag issues. Paths start with the index in `written`. */
  cardIssues: CatalogueIssue[];
  /** A monster with "While you control this soul". */
  soul: boolean;
  fields: AbilityFields;
}

/**
 * Reads a card's abilities (one text per block, empty ones included) for its kind and tags.
 * @param allowed the tags this card can have, of those its kind has (a character has only Guppy). All by default.
 */
export function analyzeAbilities(
  kind: EditorKind,
  tags: TagValues,
  abilities: readonly string[],
  allowed?: readonly Tag[],
): AbilitiesAnalysis {
  const offered = TAGS.filter(
    (t) =>
      t.kinds.includes(kind) &&
      (allowed === undefined || allowed.includes(t.tag)),
  );
  const offers = (tag: Tag) => offered.some((t) => t.tag === tag);
  const trinket = kind === "loot" && offers("trinket") && tags.trinket === true;
  const cardKind: CardKind = trinket ? "trinket" : kind;

  const entersAsItem =
    kind === "event" && abilities.map(isEntersAsItem).some(Boolean)
      ? abilities.map(isEntersAsItem)
      : undefined;
  const kinds = abilities.map(
    (_, i): CardKind => (entersAsItem && !entersAsItem[i] ? "item" : cardKind),
  );
  const read = abilities.map((text, i) => readAbilityCached(text, kinds[i]!));
  const stops = abilities.map((text, i) => {
    const r = read[i]!;
    return r.readings.length === 0 && r.stop !== undefined
      ? stopHintCached(text, kinds[i]!, r.stop)
      : undefined;
  });

  const ambush =
    kind === "loot" &&
    offers("ambush") &&
    read.some((r) => isAmbush(r.readings[0]?.tree));
  const on = (tag: Tag) =>
    tag === "ambush" ? ambush : offers(tag) && tags[tag] === true;
  const blocked = (tag: Tag): string | undefined =>
    tag === "ambush" && trinket
      ? "a trinket stays in play, so it can't also go into a monster slot."
      : tag === "trinket" && ambush
        ? "an ambush card goes into a monster slot, so it can't also stay in play."
        : undefined;
  const stuck = (tag: Tag) => blocked(tag) !== undefined && !on(tag);

  const wordings = read.map((r) => r.readings[0]?.text);
  const written = abilities
    .map((text, index) => ({ text, reading: read[index]!, index }))
    .filter((a) => a.text.trim() !== "");
  const valid = written.every(
    (a) => a.reading.readings[0]?.issues.length === 0,
  );
  const trees: AbilityNode[] = valid
    ? written.map((a) => a.reading.readings[0]!.tree)
    : [];
  const effectOutcome = written.map((a) => wordings[a.index] ?? a.text.trim());
  const becomesItem = effectOutcome.some((t) => BECOMES_ITEM.test(t));
  const tagIssues = [
    on("eternal") && kind === "loot" && !trinket && !becomesItem
      ? 'A loot card can be eternal only as a trinket, or if it becomes an item ("This becomes an item with …").'
      : undefined,
    on("guppy") && kind === "loot" && !trinket && !becomesItem
      ? "Guppy counts the items a player has in play: a loot card can be a guppy item only as a trinket, or if it becomes an item."
      : undefined,
    on("eternal") && kind === "event" && !becomesItem
      ? 'An event can be eternal only if it becomes an item ("When this enters play, it becomes an item. …" or "This becomes an item with …").'
      : undefined,
    on("eternal") && kind === "monster" && !becomesItem
      ? 'A monster can be eternal only if it becomes an item ("When this dies, it becomes an item with …"): eternal is about that item.'
      : undefined,
  ].filter((m): m is string => m !== undefined);
  const cardIssues = [
    ...(valid && trees.length > 0 ? validateCard(trees, cardKind) : []),
    ...tagIssues.map((message): CatalogueIssue => ({ path: [], message })),
  ];
  const soul = kind === "monster" && trees.some((t) => t.kind === "soul");
  const fields: AbilityFields = {
    ...(trinket ? { trinket: true } : {}),
    ...(on("guppy") ? { guppy: true } : {}),
    ...(on("eternal") ? { eternal: true } : {}),
    ...(on("indomitable") ? { indomitable: true } : {}),
    effectOutcome,
  };

  return {
    kind,
    cardKind,
    trinket,
    offered,
    kinds,
    readings: read,
    wordings,
    hints: stops,
    ambush,
    on,
    blocked,
    stuck,
    written,
    valid,
    trees,
    effectOutcome,
    tagIssues,
    cardIssues,
    soul,
    fields,
  };
}

/** A block's name, on its label and in the messages about it: by its place among all the blocks. */
export const abilityName = (index: number) => `Ability ${index + 1}`;
