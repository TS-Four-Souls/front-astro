import {
  validateCard,
  type AbilityNode,
  type CardKind,
} from "@/shared/effectCatalogue";
import { readAbility, type AbilityReading } from "@/shared/effectEditor";
import { cn } from "@/utils/cn";
import { useMemo, useRef, useState } from "react";
import { AbilityField } from "./ability-field";

const KINDS: { kind: CardKind; label: string; about: string }[] = [
  { kind: "item", label: "Item", about: "a treasure, starting item or character" },
  { kind: "trinket", label: "Trinket", about: "a loot card that stays in play" },
  { kind: "loot", label: "Loot", about: "played from the hand" },
  { kind: "monster", label: "Monster", about: "in a monster slot" },
  { kind: "event", label: "Event", about: "a monster deck card that happens" },
  { kind: "curse", label: "Curse", about: "given to a player" },
  { kind: "room", label: "Room", about: "in a room slot" },
];

interface Ability {
  key: number;
  text: string;
}

/**
 * The effect editor: a card's abilities written from the effect catalogue (what the game runs), with what can come next
 * at the cursor. Nothing typed outside the catalogue is taken: an ability counts once it reads as one of its trees.
 */
export const EffectEditorPage = () => {
  const [kind, setKind] = useState<CardKind>("item");
  const [abilities, setAbilities] = useState<Ability[]>([{ key: 0, text: "" }]);
  const [copied, setCopied] = useState(false);
  const keys = useRef(1);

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
      : kind;

  const readings = useMemo(
    () => abilities.map((a, i) => readAbility(a.text, kindOf(i))),
    [abilities, kind, entersAsItem],
  );

  const written = abilities
    .map((a, i) => ({ text: a.text, reading: readings[i]!, index: i }))
    .filter((a) => a.text.trim() !== "");
  const valid = written.every((a) => a.reading.readings[0]?.issues.length === 0);
  const trees: AbilityNode[] = valid
    ? written.map((a) => a.reading.readings[0]!.tree)
    : [];
  const cardIssues =
    valid && trees.length > 0 ? validateCard(trees, kind) : [];
  const effectOutcome = written.map(
    (a) => a.reading.readings[0]?.text ?? a.text.trim(),
  );
  const soul =
    kind === "monster" && trees.some((t) => t.kind === "soul");

  const setText = (i: number, text: string) =>
    setAbilities((list) =>
      list.map((a, j) => (j === i ? { ...a, text } : a)),
    );

  const copy = async () => {
    await navigator.clipboard.writeText(JSON.stringify(effectOutcome, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="min-h-screen bg-taupe-800 text-white">
      <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8">
        <header className="flex flex-col gap-2">
          <h1 className="font-main text-4xl">Effect editor</h1>
          <p className="text-taupe-200">
            Write a card's abilities with what the game knows how to run. Type,
            or press <Key>Ctrl</Key>+<Key>Space</Key>, to see what can come
            next: <Key>↑</Key> <Key>↓</Key> to choose, <Key>Enter</Key> or{" "}
            <Key>Tab</Key> to write it, <Key>Esc</Key> to close. Once written,
            type over its number, then <Key>Tab</Key> to go on.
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
                onClick={() => setKind(k.kind)}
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
        </section>

        <section className="flex flex-col gap-5">
          <h2 className="text-sm text-taupe-300 uppercase">Abilities</h2>
          {abilities.map((a, i) => (
            <div key={a.key} className="flex flex-col gap-1.5">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <AbilityField
                    text={a.text}
                    kind={kindOf(i)}
                    onChange={(text) => setText(i, text)}
                    invalidFrom={readings[i]!.stop}
                    autoFocus={i === abilities.length - 1 && i > 0}
                  />
                </div>
                {abilities.length > 1 && (
                  <button
                    type="button"
                    title="Remove this ability"
                    onClick={() =>
                      setAbilities((list) => list.filter((_, j) => j !== i))
                    }
                    className="mt-1.5 cursor-pointer rounded-md px-2 py-1 text-taupe-300 hover:bg-taupe-700 hover:text-white">
                    ✕
                  </button>
                )}
              </div>
              <Status
                text={a.text}
                reading={readings[i]!}
                onUse={(text) => setText(i, text)}
              />
            </div>
          ))}
          <button
            type="button"
            onClick={() =>
              setAbilities((list) => [...list, { key: keys.current++, text: "" }])
            }
            className="self-start cursor-pointer rounded-md bg-taupe-700 px-3 py-1.5 text-sm hover:bg-taupe-600">
            + Add an ability
          </button>
        </section>

        {(cardIssues.length > 0 || soul) && (
          <section className="flex flex-col gap-1 text-sm">
            {cardIssues.map((issue, i) => (
              <p key={i} className="text-red-300">
                {typeof issue.path[0] === "number" &&
                  `Ability ${written[issue.path[0]]!.index + 1}: `}
                {issue.message}
              </p>
            ))}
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
            <h2 className="text-sm text-taupe-300 uppercase">effectOutcome</h2>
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
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <pre className="overflow-x-auto rounded-md bg-taupe-900 p-3 text-xs whitespace-pre-wrap text-taupe-100">
            {JSON.stringify(effectOutcome, null, 2)}
          </pre>
        </section>
      </main>
    </div>
  );
};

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
  onUse,
}: {
  text: string;
  reading: AbilityReading;
  onUse: (text: string) => void;
}) => {
  if (text.trim() === "") return null;
  const best = reading.readings[0];
  if (!best) {
    const stop = reading.stop ?? 0;
    if (text.slice(stop).trim() === "")
      return (
        <p className="text-sm text-taupe-300">
          Not finished: press <Key>Ctrl</Key>+<Key>Space</Key> at the end to see
          what can come next.
        </p>
      );
    return (
      <p className="text-sm text-taupe-200">
        Not in the catalogue from here:{" "}
        <span className="font-mono whitespace-pre-wrap">
          {text.slice(Math.max(0, stop - 30), stop)}
          <span className="bg-red-500/30 text-red-200 underline decoration-red-400 decoration-wavy">
            {text.slice(stop, stop + 60)}
          </span>
        </span>
      </p>
    );
  }
  if (best.issues.length > 0)
    return (
      <div className="flex flex-col gap-0.5 text-sm">
        {best.issues.map((issue, i) => (
          <p key={i} className="text-red-300">
            {issue.message}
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
