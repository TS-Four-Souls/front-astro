import {
  LanguageProvider,
  useLanguageContext,
} from "@/components/contexts/language-context";
import { cn } from "@/utils/cn";
import { useState } from "react";
import { TAGS, type EditorKind, type TagValues } from "./abilities-analysis";
import {
  AbilityCardIssues,
  AbilityList,
  AbilityTags,
  KeyText,
  useAbilitiesEditor,
} from "./abilities-editor";

/** The kinds of card offered, named by effectEditor.page.kinds.<kind>. */
const KINDS: readonly EditorKind[] = [
  "item",
  "loot",
  "monster",
  "event",
  "curse",
  "room",
];

/**
 * The effect editor: a card's abilities written from the effect catalogue (what the game runs), with what can come next
 * at the cursor. Nothing typed outside the catalogue is taken: an ability counts once it reads as one of its trees.
 * The abilities and tags are edited by the same parts as in the card maker (abilities-editor.tsx).
 * A page of its own: it brings its translations.
 */
export const EffectEditorPage = () => (
  <LanguageProvider>
    <EffectEditor />
  </LanguageProvider>
);

const EffectEditor = () => {
  const { t } = useLanguageContext();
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
          <h1 className="font-main text-4xl">{t("effectEditor.page.title")}</h1>
          <p className="text-taupe-200">
            <KeyText text={t("effectEditor.page.intro")} />
          </p>
        </header>

        <section className="flex flex-col gap-2">
          <h2 className="text-sm text-taupe-300 uppercase">
            {t("effectEditor.page.cardHeading")}
          </h2>
          <div className="flex flex-wrap gap-2">
            {KINDS.map((k) => (
              <button
                key={k}
                type="button"
                title={t(`effectEditor.page.kinds.${k}.about`)}
                aria-pressed={k === kind}
                onClick={() => chooseKind(k)}
                className={cn(
                  "cursor-pointer rounded-md px-3 py-1.5 text-sm transition-colors",
                  k === kind
                    ? "bg-taupe-200 text-taupe-900"
                    : "bg-taupe-700 hover:bg-taupe-600",
                )}>
                {t(`effectEditor.page.kinds.${k}.label`)}
              </button>
            ))}
          </div>
          <p className="text-sm text-taupe-300">
            {t(`effectEditor.page.kinds.${kind}.about`)}
          </p>
          <AbilityTags editor={editor} />
        </section>

        <AbilityList editor={editor} />

        <AbilityCardIssues editor={editor} />

        <section className="flex flex-col gap-2">
          <div className="flex items-center gap-3">
            <h2 className="text-sm text-taupe-300 uppercase">
              {t("effectEditor.page.fieldsHeading")}
            </h2>
            <span
              className={cn(
                "text-xs",
                valid && cardIssues.length === 0 && written.length > 0
                  ? "text-green-300"
                  : "text-taupe-400",
              )}>
              {written.length === 0
                ? t("effectEditor.page.status.empty")
                : valid && cardIssues.length === 0
                  ? t("effectEditor.page.status.ready")
                  : t("effectEditor.page.status.invalid")}
            </span>
            <button
              type="button"
              onClick={copy}
              className="ml-auto cursor-pointer rounded-md bg-taupe-700 px-3 py-1 text-sm hover:bg-taupe-600">
              {copied === "copied"
                ? t("effectEditor.page.copy.copied")
                : copied === "failed"
                  ? t("effectEditor.page.copy.failed")
                  : t("effectEditor.page.copy.button")}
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
