import { cn } from "@/utils/cn";
import { useState } from "react";
import { TAGS, type EditorKind, type TagValues } from "./abilities-analysis";
import {
  AbilityCardIssues,
  AbilityList,
  AbilityTags,
  Key,
  useAbilitiesEditor,
} from "./abilities-editor";

const KINDS: { kind: EditorKind; label: string; about: string }[] = [
  {
    kind: "item",
    label: "Item",
    about: "a treasure, starting item or character",
  },
  { kind: "loot", label: "Loot", about: "played from the hand" },
  { kind: "monster", label: "Monster", about: "in a monster slot" },
  { kind: "event", label: "Event", about: "a monster deck card that happens" },
  { kind: "curse", label: "Curse", about: "given to a player" },
  { kind: "room", label: "Room", about: "in a room slot" },
];

/**
 * The effect editor: a card's abilities written from the effect catalogue (what the game runs), with what can come next
 * at the cursor. Nothing typed outside the catalogue is taken: an ability counts once it reads as one of its trees.
 * The abilities and tags are edited by the same parts as in the card maker (abilities-editor.tsx).
 */
export const EffectEditorPage = () => {
  const [kind, setKind] = useState<EditorKind>("item");
  const [tags, setTags] = useState<TagValues>({});
  const [abilities, setAbilities] = useState<string[]>([""]);
  const [copied, setCopied] = useState<"" | "copied" | "failed">("");
  const editor = useAbilitiesEditor({
    kind,
    tags,
    abilities,
    onTagsChange: setTags,
    onAbilitiesChange: setAbilities,
  });
  const { written, valid, cardIssues, fields } = editor.analysis;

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

  const chooseKind = (next: EditorKind) => {
    setKind(next);
    // Tags of another kind of card don't come back unseen.
    setTags((t) =>
      Object.fromEntries(
        Object.entries(t).filter(([tag]) =>
          TAGS.some((d) => d.tag === tag && d.kinds.includes(next)),
        ),
      ),
    );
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
          <AbilityTags editor={editor} />
        </section>

        <AbilityList editor={editor} />

        <AbilityCardIssues editor={editor} />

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
              {copied === "copied"
                ? "Copied"
                : copied === "failed"
                  ? "Select and copy it"
                  : "Copy"}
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
