import {
  validateCard,
  type AbilityNode,
  type CardKind,
  type CatalogueIssue,
} from "@/shared/effectCatalogue";
import { readAbility, stopHint, type AbilityReading } from "@/shared/effectEditor";
import { cn } from "@/utils/cn";
import { useId, useMemo, useRef, useState } from "react";
import { AbilityField } from "./ability-field";

/** The kinds of card to choose from: a trinket is a loot card with its tag. */
type Kind = Exclude<CardKind, "trinket">;

const KINDS: { kind: Kind; label: string; about: string }[] = [
  { kind: "item", label: "Item", about: "a treasure, starting item or character" },
  { kind: "loot", label: "Loot", about: "played from the hand" },
  { kind: "monster", label: "Monster", about: "in a monster slot" },
  { kind: "event", label: "Event", about: "a monster deck card that happens" },
  { kind: "curse", label: "Curse", about: "given to a player" },
  { kind: "room", label: "Room", about: "in a room slot" },
];

type Tag = "trinket" | "ambush" | "guppy" | "eternal" | "indomitable";

/** The tags of a custom card (customCards.ts), on the kinds of card that have them. */
const TAGS: { tag: Tag; label: string; kinds: Kind[]; about: string }[] = [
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
const AMBUSH = "Ambush";
const isAmbush = (tree: AbilityNode | undefined) =>
  tree?.kind === "play" &&
  tree.effect.kind === "leaf" &&
  tree.effect.id === "ambush";
const BECOMES_ITEM = /\bbecomes an item\b/i;

interface Ability {
  key: number;
  text: string;
}

/**
 * The effect editor: a card's abilities written from the effect catalogue (what the game runs), with what can come next
 * at the cursor. Nothing typed outside the catalogue is taken: an ability counts once it reads as one of its trees.
 */
export const EffectEditorPage = () => {
  const [kind, setKind] = useState<Kind>("item");
  const [tags, setTags] = useState<Partial<Record<Tag, boolean>>>({});
  const [abilities, setAbilities] = useState<Ability[]>([{ key: 0, text: "" }]);
  const [copied, setCopied] = useState<"" | "copied" | "failed">("");
  const keys = useRef(1);
  /** The block "+ Add an ability" added: the one to focus. */
  const added = useRef<number | null>(null);
  /** For the ids that tie the labels, reasons and messages to their fields. */
  const ids = useId();

  const offered = TAGS.filter((t) => t.kinds.includes(kind));
  const trinket = kind === "loot" && tags.trinket === true;
  /** The kind of card the catalogue reads the abilities for. */
  const cardKind: CardKind = trinket ? "trinket" : kind;

  // An event that "enters play as an item": its other abilities are an item's.
  const entersAsItem = useMemo(
    () =>
      kind === "event" &&
      abilities.map((a) => isEntersAsItem(a.text)),
    [kind, abilities],
  );
  const kindOf = (i: number): CardKind =>
    entersAsItem && entersAsItem.some(Boolean) && !entersAsItem[i]
      ? "item"
      : cardKind;

  const readings = useMemo(
    () => abilities.map((a, i) => readAbility(a.text, kindOf(i))),
    [abilities, cardKind, entersAsItem],
  );
  // Why a text stops being read, where it does: what it needs first, or what could go on there.
  const hints = useMemo(
    () =>
      abilities.map((a, i) => {
        const r = readings[i]!;
        return r.readings.length === 0 && r.stop !== undefined
          ? stopHint(a.text, kindOf(i), r.stop)
          : undefined;
      }),
    [readings],
  );
  const ambush =
    kind === "loot" && readings.some((r) => isAmbush(r.readings[0]?.tree));
  const on = (tag: Tag) =>
    tag === "ambush"
      ? ambush
      : offered.some((t) => t.tag === tag) && tags[tag] === true;

  const toggle = (tag: Tag) => {
    if (tag === "ambush") {
      // From the abilities as shown (their readings are this render's).
      if (ambush) {
        const rest = abilities.filter((_, i) => !isAmbush(readings[i]?.readings[0]?.tree));
        setAbilities(rest.length > 0 ? rest : [{ key: keys.current++, text: "" }]);
      } else {
        const last = abilities.at(-1);
        const kept = last && last.text.trim() === "" ? abilities.slice(0, -1) : abilities;
        setAbilities([...kept, { key: keys.current++, text: AMBUSH }]);
      }
      return;
    }
    setTags((t) => ({ ...t, [tag]: !t[tag] }));
  };
  /** Why a tag can't be set with the others. */
  const blocked = (tag: Tag): string | undefined =>
    tag === "ambush" && trinket
      ? "a trinket stays in play, so it can't also go into a monster slot."
      : tag === "trinket" && ambush
        ? "an ambush card goes into a monster slot, so it can't also stay in play."
        : undefined;
  /** Can't be set now: still focusable, so that its reason can be reached. */
  const stuck = (tag: Tag) => blocked(tag) !== undefined && !on(tag);

  const written = abilities
    .map((a, i) => ({ text: a.text, reading: readings[i]!, index: i }))
    .filter((a) => a.text.trim() !== "");
  const valid = written.every((a) => a.reading.readings[0]?.issues.length === 0);
  const trees: AbilityNode[] = valid
    ? written.map((a) => a.reading.readings[0]!.tree)
    : [];
  const effectOutcome = written.map(
    (a) => a.reading.readings[0]?.text ?? a.text.trim(),
  );
  const becomesItem = effectOutcome.some((t) => BECOMES_ITEM.test(t));
  // The tags' rules (customCards.ts), as the server checks them.
  const tagIssues = [
    on("eternal") && kind === "loot" && !trinket && !becomesItem
      ? "A loot card can be eternal only as a trinket, or if it becomes an item (\"This becomes an item with …\")."
      : undefined,
    on("guppy") && kind === "loot" && !trinket && !becomesItem
      ? "Guppy counts the items a player has in play: a loot card can be a guppy item only as a trinket, or if it becomes an item."
      : undefined,
    on("eternal") && kind === "event" && !becomesItem
      ? "An event can be eternal only if it becomes an item (\"When this enters play, it becomes an item. …\" or \"This becomes an item with …\")."
      : undefined,
    on("eternal") && kind === "monster" && !becomesItem
      ? "A monster can be eternal only if it becomes an item (\"When this dies, it becomes an item with …\"): eternal is about that item."
      : undefined,
  ].filter((m): m is string => m !== undefined);
  const cardIssues = [
    ...(valid && trees.length > 0 ? validateCard(trees, cardKind) : []),
    ...tagIssues.map((message): CatalogueIssue => ({ path: [], message })),
  ];
  const soul =
    kind === "monster" && trees.some((t) => t.kind === "soul");
  /** The card's fields this page writes: its tags and its abilities. */
  const fields = {
    ...(trinket ? { trinket: true } : {}),
    ...(on("guppy") ? { guppy: true } : {}),
    ...(on("eternal") ? { eternal: true } : {}),
    ...(on("indomitable") ? { indomitable: true } : {}),
    effectOutcome,
  };

  const setText = (i: number, text: string) =>
    setAbilities((list) =>
      list.map((a, j) => (j === i ? { ...a, text } : a)),
    );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(fields, null, 2));
      setCopied("copied");
    } catch {
      // No clipboard (a page over plain http): the JSON is there to select.
      setCopied("failed");
    }
    setTimeout(() => setCopied(""), 2000);
  };

  const chooseKind = (next: Kind) => {
    setKind(next);
    // Tags of another kind of card don't come back unseen.
    setTags((t) => Object.fromEntries(Object.entries(t).filter(([tag]) => TAGS.some((d) => d.tag === tag && d.kinds.includes(next)))));
  };

  return (
    <div className="min-h-screen bg-taupe-800 text-white">
      <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8">
        <header className="flex flex-col gap-2">
          <h1 className="font-main text-4xl">Effect editor</h1>
          <p className="text-taupe-200">
            Write a card's abilities with what the game knows how to run. Type,
            or press <Key>Ctrl</Key>+<Key>Space</Key> or <Key>Alt</Key>+
            <Key>↓</Key> (or click <span aria-hidden="true">▾</span>
            <span className="sr-only">the Suggestions button</span> in the
            field), to see what can come next: <Key>↑</Key> <Key>↓</Key> to
            choose, <Key>Enter</Key> or <Key>Tab</Key> to write it,{" "}
            <Key>Esc</Key> to close. Once written, type over its number, then{" "}
            <Key>Tab</Key> to go on; <Key>Ctrl</Key>+<Key>Z</Key> takes it
            back. <Key>Shift</Key>+<Key>Enter</Key> starts a new line. Saved as
            written on cards.
          </p>
        </header>

        <section className="flex flex-col gap-2">
          <h2 className="text-sm text-taupe-300 uppercase">Card</h2>
          <div className="flex flex-wrap gap-2">
            {KINDS.map((k) => (
              <button
                key={k.kind}
                type="button"
                title={k.about}
                aria-pressed={k.kind === kind}
                onClick={() => chooseKind(k.kind)}
                className={cn(
                  "cursor-pointer rounded-md px-3 py-1.5 text-sm transition-colors",
                  k.kind === kind
                    ? "bg-taupe-200 text-taupe-900"
                    : "bg-taupe-700 hover:bg-taupe-600",
                )}>
                {k.label}
              </button>
            ))}
          </div>
          <p className="text-sm text-taupe-300">
            {KINDS.find((k) => k.kind === kind)!.about}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <h3 className="mr-1 text-sm text-taupe-300 uppercase">Tags</h3>
            {offered.length === 0 && (
              <span className="text-sm text-taupe-400">
                none for this kind of card
              </span>
            )}
            {offered.map((t) => {
              const set = on(t.tag);
              const off = stuck(t.tag);
              return (
                <button
                  key={t.tag}
                  type="button"
                  role="switch"
                  aria-checked={set}
                  aria-disabled={off || undefined}
                  aria-describedby={off ? `${ids}-why-${t.tag}` : undefined}
                  title={t.about}
                  onClick={() => {
                    if (!off) toggle(t.tag);
                  }}
                  className={cn(
                    "flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition-colors",
                    set
                      ? "border-amber-300/70 bg-amber-300/15 text-amber-100"
                      : "border-taupe-600 text-taupe-200",
                    off
                      ? "cursor-not-allowed opacity-40"
                      : "cursor-pointer hover:border-taupe-400",
                  )}>
                  <span
                    className={cn(
                      "size-2 rounded-full",
                      set ? "bg-amber-300" : "bg-taupe-500",
                    )}
                  />
                  {t.label}
                </button>
              );
            })}
          </div>
          {offered
            .filter((t) => stuck(t.tag))
            .map((t) => (
              <p
                key={t.tag}
                id={`${ids}-why-${t.tag}`}
                className="text-xs text-taupe-400">
                {t.label} can't be set: {blocked(t.tag)}
              </p>
            ))}
          {offered
            .filter((t) => on(t.tag))
            .map((t) => (
              <p key={t.tag} className="text-sm text-taupe-300">
                <span className="text-amber-100">{t.label}:</span> {t.about}
              </p>
            ))}
        </section>

        <section className="flex flex-col gap-5">
          <h2 className="text-sm text-taupe-300 uppercase">Abilities</h2>
          {abilities.map((a, i) => {
            const field = `${ids}-ability-${a.key}`;
            return (
              <div key={a.key} className="flex flex-col gap-1.5">
                {/* Numbered as the blocks are, empty ones too: the messages below use the same numbers. */}
                <label htmlFor={field} className="text-xs text-taupe-300">
                  {abilityName(i)}
                </label>
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <AbilityField
                      id={field}
                      describedBy={`${field}-status`}
                      text={a.text}
                      kind={kindOf(i)}
                      onChange={(text) => setText(i, text)}
                      invalidFrom={readings[i]!.stop}
                      autoFocus={a.key === added.current}
                    />
                  </div>
                  {abilities.length > 1 && (
                    <button
                      type="button"
                      title={`Remove ${abilityName(i).toLowerCase()}`}
                      aria-label={`Remove ${abilityName(i).toLowerCase()}`}
                      onClick={() =>
                        setAbilities((list) => list.filter((_, j) => j !== i))
                      }
                      className="mt-1.5 cursor-pointer rounded-md px-2 py-1 text-taupe-300 hover:bg-taupe-700 hover:text-white">
                      <span aria-hidden="true">✕</span>
                    </button>
                  )}
                </div>
                {/* Also the field's description: read with it, not at each key. */}
                <div id={`${field}-status`} className="empty:hidden">
                  <Status
                    text={a.text}
                    reading={readings[i]!}
                    hint={hints[i]}
                    onUse={(text) => setText(i, text)}
                  />
                </div>
              </div>
            );
          })}
          <button
            type="button"
            onClick={() => {
              added.current = keys.current;
              setAbilities((list) => [...list, { key: keys.current++, text: "" }]);
            }}
            className="self-start cursor-pointer rounded-md bg-taupe-700 px-3 py-1.5 text-sm hover:bg-taupe-600">
            + Add an ability
          </button>
        </section>

        {(cardIssues.length > 0 || soul) && (
          <section className="flex flex-col gap-1 text-sm">
            {cardIssues.map((issue, i) => {
              const at =
                typeof issue.path[0] === "number"
                  ? written[issue.path[0]]
                  : undefined;
              return (
                <p key={i} className="text-red-300">
                  {at && `${abilityName(at.index)}: `}
                  {issue.message}
                </p>
              );
            })}
            {soul && (
              <p className="text-taupe-200">
                "While you control this soul" also needs the monster to be
                attacked and to give a soul.
              </p>
            )}
          </section>
        )}

        <section className="flex flex-col gap-2">
          <div className="flex items-center gap-3">
            <h2 className="text-sm text-taupe-300 uppercase">Card fields</h2>
            <span
              className={cn(
                "text-xs",
                valid && cardIssues.length === 0 && written.length > 0
                  ? "text-green-300"
                  : "text-taupe-400",
              )}>
              {written.length === 0
                ? "nothing written yet"
                : valid && cardIssues.length === 0
                  ? "ready for a custom card"
                  : "not every ability is valid yet"}
            </span>
            <button
              type="button"
              onClick={copy}
              className="ml-auto cursor-pointer rounded-md bg-taupe-700 px-3 py-1 text-sm hover:bg-taupe-600">
              {copied === "copied" ? "Copied" : copied === "failed" ? "Select and copy it" : "Copy"}
            </button>
          </div>
          <pre className="overflow-x-auto rounded-md bg-taupe-900 p-3 text-xs whitespace-pre-wrap text-taupe-100">
            {JSON.stringify(fields, null, 2)}
          </pre>
        </section>
      </main>
    </div>
  );
};

/** A block's name, on its label and in the messages about it: by its place among all the blocks. */
const abilityName = (index: number) => `Ability ${index + 1}`;

const isEntersAsItem = (text: string) =>
  readAbility(text, "event").readings[0]?.tree.kind === "entersAsItem";

const Key = ({ children }: { children: React.ReactNode }) => (
  <kbd className="rounded border border-taupe-500 bg-taupe-700 px-1 font-mono text-xs">
    {children}
  </kbd>
);

/** What the ability reads as: valid with its card wording, what is wrong with it, or where it stops being read. */
const Status = ({
  text,
  reading,
  hint,
  onUse,
}: {
  text: string;
  reading: AbilityReading;
  /** Why it stops being read (stopHint). */
  hint?: string;
  onUse: (text: string) => void;
}) => {
  if (text.trim() === "") return null;
  const best = reading.readings[0];
  if (!best) {
    const stop = reading.stop ?? 0;
    if (text.slice(stop).trim() === "")
      return (
        <p className="text-sm text-taupe-300">
          Not finished: press <Key>Ctrl</Key>+<Key>Space</Key> or{" "}
          <Key>Alt</Key>+<Key>↓</Key> at the end to see what can come next.
        </p>
      );
    return (
      <div className="flex flex-col gap-0.5 text-sm">
        <p className="text-taupe-200">
          Not in the catalogue from here:{" "}
          <span className="font-mono whitespace-pre-wrap">
            {text.slice(Math.max(0, stop - 30), stop)}
            <span className="bg-red-500/30 text-red-200 underline decoration-red-400 decoration-wavy">
              {text.slice(stop, stop + 60)}
            </span>
          </span>
        </p>
        {hint && <p className="text-red-300">{hint}</p>}
      </div>
    );
  }
  if (best.issues.length > 0)
    return (
      <div className="flex flex-col gap-0.5 text-sm">
        {[...new Set(best.issues.map((issue) => issue.message))].map((message) => (
          <p key={message} className="text-red-300">
            {message}
          </p>
        ))}
      </div>
    );
  const same = best.text === text.trim();
  return (
    <div className="flex items-baseline gap-2 text-sm">
      <span className="text-green-300">✓ Valid</span>
      {!same && (
        <>
          <span className="min-w-0 flex-1 truncate text-taupe-300">
            on a card: <span className="font-mono">{best.text}</span>
          </span>
          <button
            type="button"
            onClick={() => onUse(best.text)}
            className="shrink-0 cursor-pointer rounded-md bg-taupe-700 px-2 py-0.5 text-xs hover:bg-taupe-600">
            Use this wording
          </button>
        </>
      )}
    </div>
  );
};
