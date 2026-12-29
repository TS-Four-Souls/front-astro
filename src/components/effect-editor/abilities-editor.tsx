/**
 * A card's abilities and tags, written from the effect catalogue (CUSTOM_CARDS_PLAN.md §4.5), as a controlled component:
 * the effect editor page and the card maker keep the abilities and tags, this edits them.
 *
 * `useAbilitiesEditor` holds what the parts share (the blocks' keys, the readings); `AbilityTags`, `AbilityList` and
 * `AbilityCardIssues` draw them where the page wants them, and `AbilitiesEditor` draws all three in that order.
 */
import type { AbilityReading } from "@/shared/effectEditor";
import { cn } from "@/utils/cn";
import { useId, useMemo, useRef, type ReactNode } from "react";
import {
  AMBUSH,
  abilityName,
  analyzeAbilities,
  isAmbush,
  type AbilitiesAnalysis,
  type EditorKind,
  type SetTag,
  type Tag,
  type TagValues,
} from "./abilities-analysis";
import { AbilityField } from "./ability-field";

export interface AbilitiesEditorProps {
  kind: EditorKind;
  tags: TagValues;
  /** One text per block, empty ones included. */
  abilities: readonly string[];
  onTagsChange: (tags: TagValues) => void;
  onAbilitiesChange: (abilities: string[]) => void;
  /** The tags this card can have, of those its kind has (a character: Guppy only). All by default. */
  allowedTags?: readonly Tag[];
}

export interface AbilitiesEditor {
  props: AbilitiesEditorProps;
  analysis: AbilitiesAnalysis;
  /** For the ids that tie the labels, reasons and messages to their fields. */
  ids: string;
  /** A stable key per block. */
  keys: readonly number[];
  /** The block "+ Add an ability" added: the one to focus. */
  added: number | null;
  toggle: (tag: Tag) => void;
  setText: (index: number, text: string) => void;
  add: () => void;
  remove: (index: number) => void;
}

/** The state the parts of the editor share. Remount it (a React key) to edit another card. */
export function useAbilitiesEditor(
  props: AbilitiesEditorProps,
): AbilitiesEditor {
  const {
    kind,
    tags,
    abilities,
    onTagsChange,
    onAbilitiesChange,
    allowedTags,
  } = props;
  const ids = useId();
  const keys = useRef<number[]>([]);
  const next = useRef(0);
  const added = useRef<number | null>(null);
  // Blocks added or taken away from outside (a card opened, a reading's wording used) get keys here.
  while (keys.current.length < abilities.length)
    keys.current.push(next.current++);
  if (keys.current.length > abilities.length)
    keys.current.length = abilities.length;

  const analysis = useMemo(
    () => analyzeAbilities(kind, tags, abilities, allowedTags),
    [kind, tags, abilities, allowedTags],
  );

  const toggle = (tag: Tag) => {
    if (tag === "ambush") {
      // From the abilities as shown (their readings are this render's).
      if (analysis.ambush) {
        const kept = abilities
          .map((text, i) => ({ text, key: keys.current[i]! }))
          .filter((_, i) => !isAmbush(analysis.readings[i]?.readings[0]?.tree));
        if (kept.length > 0) {
          keys.current = kept.map((a) => a.key);
          onAbilitiesChange(kept.map((a) => a.text));
        } else {
          keys.current = [next.current++];
          onAbilitiesChange([""]);
        }
      } else {
        const last = abilities.at(-1);
        const kept =
          last !== undefined && last.trim() === ""
            ? abilities.slice(0, -1)
            : [...abilities];
        keys.current = [...keys.current.slice(0, kept.length), next.current++];
        onAbilitiesChange([...kept, AMBUSH]);
      }
      return;
    }
    onTagsChange({ ...tags, [tag]: !tags[tag as SetTag] });
  };

  return {
    props,
    analysis,
    ids,
    keys: keys.current,
    added: added.current,
    toggle,
    setText: (index, text) =>
      onAbilitiesChange(abilities.map((a, j) => (j === index ? text : a))),
    add: () => {
      added.current = next.current;
      keys.current = [...keys.current, next.current++];
      onAbilitiesChange([...abilities, ""]);
    },
    remove: (index) => {
      keys.current = keys.current.filter((_, j) => j !== index);
      onAbilitiesChange(abilities.filter((_, j) => j !== index));
    },
  };
}

type Heading = "h2" | "h3" | "h4";

/** The tags the card can have, as switches, with why one can't be set and what each set one does. */
export const AbilityTags = ({
  editor,
  heading: H = "h3",
}: {
  editor: AbilitiesEditor;
  heading?: Heading;
}) => {
  const { analysis, ids, toggle } = editor;
  const { offered, on, stuck, blocked } = analysis;
  return (
    <>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <H className="mr-1 text-sm text-taupe-300 uppercase">Tags</H>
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
    </>
  );
};

/** One block per ability, with how it reads under it, and "+ Add an ability". */
export const AbilityList = ({
  editor,
  heading: H = "h2",
  messages,
}: {
  editor: AbilitiesEditor;
  heading?: Heading;
  /** More messages under a block (by its index), read with its field: the card maker's checks. */
  messages?: (index: number) => readonly string[];
}) => {
  const { analysis, ids, keys, added, props, setText, add, remove } = editor;
  const { abilities } = props;
  return (
    <section className="flex flex-col gap-5">
      <H className="text-sm text-taupe-300 uppercase">Abilities</H>
      {abilities.map((text, i) => {
        const key = keys[i]!;
        const field = `${ids}-ability-${key}`;
        const more = messages?.(i) ?? [];
        return (
          <div key={key} className="flex flex-col gap-1.5">
            {/* Numbered as the blocks are, empty ones too: the messages below use the same numbers. */}
            <label htmlFor={field} className="text-xs text-taupe-300">
              {abilityName(i)}
            </label>
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <AbilityField
                  id={field}
                  describedBy={`${field}-status`}
                  text={text}
                  kind={analysis.kinds[i]!}
                  onChange={(next) => setText(i, next)}
                  invalidFrom={analysis.readings[i]!.stop}
                  autoFocus={key === added}
                />
              </div>
              {abilities.length > 1 && (
                <button
                  type="button"
                  title={`Remove ${abilityName(i).toLowerCase()}`}
                  aria-label={`Remove ${abilityName(i).toLowerCase()}`}
                  onClick={() => remove(i)}
                  className="mt-1.5 cursor-pointer rounded-md px-2 py-1 text-taupe-300 hover:bg-taupe-700 hover:text-white">
                  <span aria-hidden="true">✕</span>
                </button>
              )}
            </div>
            {/* Also the field's description: read with it, not at each key. */}
            <div id={`${field}-status`} className="empty:hidden">
              <Status
                text={text}
                reading={analysis.readings[i]!}
                wording={analysis.wordings[i]}
                hint={analysis.hints[i]}
                onUse={(wording) => setText(i, wording)}
              />
              {more.map((message) => (
                <p key={message} className="text-sm text-red-300">
                  {message}
                </p>
              ))}
            </div>
          </div>
        );
      })}
      <button
        type="button"
        onClick={add}
        className="cursor-pointer self-start rounded-md bg-taupe-700 px-3 py-1.5 text-sm hover:bg-taupe-600">
        + Add an ability
      </button>
    </section>
  );
};

/** What the abilities need from each other (validateCard) and the tags' rules. */
export const AbilityCardIssues = ({ editor }: { editor: AbilitiesEditor }) => {
  const { cardIssues, soul, written } = editor.analysis;
  if (cardIssues.length === 0 && !soul) return null;
  return (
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
          "While you control this soul" also needs the monster to be attacked
          and to give a soul.
        </p>
      )}
    </section>
  );
};

/** The tags, the abilities and what they need from each other. */
export const AbilitiesEditor = ({
  heading,
  messages,
  ...props
}: AbilitiesEditorProps & {
  /** The level of the "Abilities" heading; "Tags" is one level below. */
  heading?: "h2" | "h3";
  messages?: (index: number) => readonly string[];
}) => {
  const editor = useAbilitiesEditor(props);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <AbilityTags editor={editor} heading={heading === "h3" ? "h4" : "h3"} />
      </div>
      <AbilityList editor={editor} heading={heading} messages={messages} />
      <AbilityCardIssues editor={editor} />
    </div>
  );
};

export const Key = ({ children }: { children: ReactNode }) => (
  <kbd className="rounded border border-taupe-500 bg-taupe-700 px-1 font-mono text-xs">
    {children}
  </kbd>
);

/** What the ability reads as: valid with its card wording, what is wrong with it, or where it stops being read. */
const Status = ({
  text,
  reading,
  wording,
  hint,
  onUse,
}: {
  text: string;
  reading: AbilityReading;
  /** Its text as written on cards (analysis.wordings). */
  wording?: string;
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
          Not finished: press <Key>Ctrl</Key>+<Key>Space</Key> or <Key>Alt</Key>
          +<Key>↓</Key> at the end to see what can come next.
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
        {[...new Set(best.issues.map((issue) => issue.message))].map(
          (message) => (
            <p key={message} className="text-red-300">
              {message}
            </p>
          ),
        )}
      </div>
    );
  const card = wording ?? best.text;
  const same = card === text.trim();
  return (
    <div className="flex items-baseline gap-2 text-sm">
      <span className="text-green-300">✓ Valid</span>
      {!same && (
        <>
          <span className="min-w-0 flex-1 truncate text-taupe-300">
            on a card: <span className="font-mono">{card}</span>
          </span>
          <button
            type="button"
            onClick={() => onUse(card)}
            className="shrink-0 cursor-pointer rounded-md bg-taupe-700 px-2 py-0.5 text-xs hover:bg-taupe-600">
            Use this wording
          </button>
        </>
      )}
    </div>
  );
};
