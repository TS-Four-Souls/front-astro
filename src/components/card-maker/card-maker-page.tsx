/**
 * The card maker (CUSTOM_CARDS_PLAN.md §5): a custom set built in the browser, card by card, then exported as a
 * `.fscards` file, or uploaded from a room's lobby (it reads the same draft). The draft is saved in IndexedDB after each
 * change (cardMakerDraft.ts), and checked as the server checks uploads (cardMaker.ts).
 * The page is in English for now (M8).
 */
import {
  CUSTOM_CARD_LIMITS,
  CUSTOM_SET_FILE_EXTENSION,
  type CustomCardType,
  type CustomLanguage,
} from "@/shared/customCards";
import { readCustomSetArchiveForEditing } from "@/shared/customSetArchive";
import {
  CARD_TYPES,
  LANGUAGES,
  LANGUAGE_NAMES,
  addLanguage,
  deleteCard,
  duplicateCard,
  issuesAt,
  draftCardName,
  languageHasData,
  mainLanguage,
  manifestToDraft,
  newCard,
  newDraft,
  randomSetId,
  orderedLanguages,
  removeLanguage,
  setMainLanguage,
  typeLabel,
  updateCard,
  validateDraft,
  type Draft,
  type DraftCard,
  type DraftIssue,
} from "@/utils/cardMaker";
import {
  archiveImageToDraft,
  clearDraft,
  draftToArchive,
  loadDraft,
  saveDraft,
} from "@/utils/cardMakerDraft";
import { cn } from "@/utils/cn";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { CardForm } from "./card-form";
import { ConfirmDialog, IssuesDialog } from "./dialog";
import {
  FieldGroup,
  IssueList,
  SelectField,
  SmallButton,
  TextField,
} from "./fields";
import { releaseImageUrls } from "./image-urls";
import { SubmitDialog } from "./submit-dialog";

/** How long after a change the draft is saved, and checked. */
const SAVE_AFTER = 700;
const CHECK_AFTER = 250;
const SET_FIELDS = ["id", "name", "author", "languages"];

type Storage = "loading" | "ready" | "unavailable";
type Saving = "saved" | "pending" | "saving" | "failed";

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error);
const hasContent = (draft: Draft) =>
  draft.cards.length > 0 || draft.name.trim() !== "";


export const CardMakerPage = () => {
  const ids = useId();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [storage, setStorage] = useState<Storage>("loading");
  const [saving, setSaving] = useState<Saving>("saved");
  const [saveError, setSaveError] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [issues, setIssues] = useState<DraftIssue[] | null>(null);
  const [dialog, setDialog] = useState<ReactNode>(null);
  const [status, setStatus] = useState("");
  const [newType, setNewType] = useState<CustomCardType>("loot");
  const lastSaved = useRef<Draft | null>(null);
  const latest = useRef<Draft | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const form = useRef<HTMLDivElement>(null);
  /** Counts the times focus goes to the selected card: after it is added, duplicated or opened from the problems. */
  const [focusCard, setFocusCard] = useState(0);

  // The saved draft, or a new one.
  useEffect(() => {
    let cancelled = false;
    loadDraft().then(
      (saved) => {
        if (cancelled) return;
        lastSaved.current = saved;
        const opened = saved ?? newDraft();
        setDraft(opened);
        setSelected(opened.cards[0]?.uid ?? null);
        setStorage("ready");
      },
      (error: unknown) => {
        if (cancelled) return;
        console.warn("[Card maker] No storage:", error);
        setDraft(newDraft());
        setStorage("unavailable");
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  // Saved a moment after each change.
  const persist = useCallback((d: Draft) => {
    setSaving("saving");
    saveDraft(d).then(
      () => {
        lastSaved.current = d;
        if (latest.current === d) setSaving("saved");
      },
      (error: unknown) => {
        setSaving("failed");
        setSaveError(errorText(error));
      },
    );
  }, []);
  useEffect(() => {
    latest.current = draft;
    if (draft === null || storage !== "ready" || draft === lastSaved.current)
      return;
    setSaving("pending");
    const timer = setTimeout(() => persist(draft), SAVE_AFTER);
    return () => clearTimeout(timer);
  }, [draft, storage, persist]);

  // Saved at once when the page is left or hidden; without storage, leaving asks first.
  useEffect(() => {
    const flush = () => {
      const d = latest.current;
      if (d !== null && storage === "ready" && d !== lastSaved.current)
        persist(d);
    };
    const onHidden = () => {
      if (document.visibilityState === "hidden") flush();
    };
    const onLeave = (event: BeforeUnloadEvent) => {
      if (
        storage === "unavailable" &&
        latest.current !== null &&
        hasContent(latest.current)
      )
        event.preventDefault();
    };
    window.addEventListener("pagehide", flush);
    window.addEventListener("beforeunload", onLeave);
    document.addEventListener("visibilitychange", onHidden);
    return () => {
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("beforeunload", onLeave);
      document.removeEventListener("visibilitychange", onHidden);
    };
  }, [storage, persist]);

  // Checked a moment after each change.
  const checkedOnce = useRef(false);
  useEffect(() => {
    if (draft === null) return;
    const timer = setTimeout(
      () => {
        checkedOnce.current = true;
        setIssues(validateDraft(draft).issues);
      },
      checkedOnce.current ? CHECK_AFTER : 0,
    );
    return () => clearTimeout(timer);
  }, [draft]);

  // Object URLs of images the draft no longer has are revoked.
  const images = draft?.images;
  useEffect(() => {
    if (images)
      releaseImageUrls(Object.values(images).map((image) => image.blob));
  }, [images]);

  // Focus on the card just added, duplicated or opened from the problems.
  useEffect(() => {
    if (focusCard > 0) form.current?.querySelector<HTMLElement>("h2")?.focus();
  }, [focusCard]);

  const changeDraft = useCallback(
    (update: (d: Draft) => Draft) =>
      setDraft((d) => (d === null ? d : update(d))),
    [],
  );
  const close = () => setDialog(null);

  const byCard = useMemo(() => {
    const map = new Map<string, DraftIssue[]>();
    for (const issue of issues ?? [])
      if (issue.cardId !== undefined)
        map.set(issue.cardId, [...(map.get(issue.cardId) ?? []), issue]);
    return map;
  }, [issues]);

  if (draft === null)
    return (
      <div className="min-h-screen bg-taupe-800 text-white">
        <main className="mx-auto max-w-3xl px-4 py-8">
          <h1 className="font-main text-4xl">Card maker</h1>
          <p className="mt-4 text-taupe-200">
            Opening the set saved in this browser…
          </p>
        </main>
      </div>
    );

  const card = draft.cards.find((c) => c.uid === selected);
  const setIssuesOnly = (issues ?? []).filter(
    (issue) => issue.cardId === undefined,
  );
  const total = issues?.length ?? 0;

  const select = (uid: string | null, focus = false) => {
    if (focus) setFocusCard((n) => n + 1);
    setSelected(uid);
  };

  const addCard = () => {
    const created = newCard(newType, draft.cards);
    changeDraft((d) => ({ ...d, cards: [...d.cards, created] }));
    select(created.uid, true);
  };

  const askDelete = (target: DraftCard) =>
    setDialog(
      <ConfirmDialog
        title={`Delete "${draftCardName(target, draft)}"?`}
        confirmLabel="Delete"
        onCancel={close}
        onConfirm={() => {
          close();
          const index = draft.cards.findIndex((c) => c.uid === target.uid);
          const neighbour = draft.cards[index + 1] ?? draft.cards[index - 1];
          changeDraft((d) => deleteCard(d, target.uid));
          select(neighbour?.uid ?? null);
        }}>
        <p>
          The card, its images and its boxes are deleted. This can't be undone.
        </p>
      </ConfirmDialog>,
    );

  const duplicate = (target: DraftCard) => {
    const result = duplicateCard(draft, target.uid);
    setDraft(result.draft);
    if (result.uid) select(result.uid, true);
  };

  const askNewSet = () => {
    const start = () => {
      close();
      if (storage === "ready") void clearDraft().catch(() => {});
      lastSaved.current = null;
      setDraft(newDraft());
      select(null);
      setStatus("");
    };
    if (!hasContent(draft)) return start();
    setDialog(
      <ConfirmDialog
        title="Start a new set?"
        confirmLabel="Start a new set"
        onCancel={close}
        onConfirm={start}>
        <p>
          "{draft.name.trim() || draft.id}" and its {draft.cards.length} card
          {draft.cards.length === 1 ? "" : "s"} are deleted from this browser.
          Export it first to keep it.
        </p>
      </ConfirmDialog>,
    );
  };

  const toggleLanguage = (lang: CustomLanguage, on: boolean) => {
    if (on) return changeDraft((d) => addLanguage(d, lang));
    if (!languageHasData(draft, lang))
      return changeDraft((d) => removeLanguage(d, lang));
    setDialog(
      <ConfirmDialog
        title={`Remove ${LANGUAGE_NAMES[lang]}?`}
        confirmLabel={`Remove ${LANGUAGE_NAMES[lang]}`}
        onCancel={close}
        onConfirm={() => {
          close();
          changeDraft((d) => removeLanguage(d, lang));
        }}>
        <p>
          Every card's {LANGUAGE_NAMES[lang]} name, quote, image and boxes are
          deleted. This can't be undone.
        </p>
      </ConfirmDialog>,
    );
  };

  async function onOpenFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setStatus(`Opening ${file.name}…`);
    const read = readCustomSetArchiveForEditing(
      new Uint8Array(await file.arrayBuffer()),
    );
    if (!read.success) {
      setStatus("");
      setDialog(
        <IssuesDialog
          title="This file can't be opened"
          issues={read.issues}
          onClose={close}>
          <p>{file.name} is not a custom set the card maker can open:</p>
        </IssuesDialog>,
      );
      return;
    }
    const opened = await Promise.all(
      read.images.map(async (image) => ({
        cardId: image.cardId,
        lang: image.lang,
        ...(await archiveImageToDraft(image.bytes)),
      })),
    );
    setStatus("");
    const open = () => {
      const { draft: next, notes } = manifestToDraft(read.manifest, opened);
      setDraft(next);
      select(next.cards[0]?.uid ?? null);
      const found = [...read.issues, ...notes];
      setStatus(`${file.name} is open.`);
      setDialog(
        found.length === 0 ? null : (
          <IssuesDialog
            title={`${file.name} is open`}
            issues={found}
            onClose={close}>
            <p>
              The file had these problems. What is still to fix is listed under
              Problems, and next to each field.
            </p>
          </IssuesDialog>
        ),
      );
    };
    // The draft as it is now, after reading the file.
    const current = latest.current;
    if (current === null || !hasContent(current)) return open();
    setDialog(
      <ConfirmDialog
        title="Replace the current set?"
        confirmLabel="Open the file"
        onCancel={close}
        onConfirm={() => {
          close();
          open();
        }}>
        <p>
          Opening {file.name} replaces "{current.name.trim() || current.id}" and
          its {current.cards.length} card
          {current.cards.length === 1 ? "" : "s"} in this browser. Export it
          first to keep it.
        </p>
      </ConfirmDialog>,
    );
  }

  async function onExport() {
    if (draft === null) return;
    setStatus("Exporting…");
    const result = await draftToArchive(draft);
    if (!result.success) {
      setStatus("");
      setDialog(
        <IssuesDialog
          title="Not exported yet"
          issues={result.issues}
          onClose={close}>
          <p>The set is exported once it has no problem left:</p>
        </IssuesDialog>,
      );
      return;
    }
    const url = URL.createObjectURL(result.file);
    const link = document.createElement("a");
    link.href = url;
    link.download = result.file.name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    setStatus(
      `${result.file.name} is downloaded (${(result.file.size / 1024 / 1024).toFixed(1)} MB). Add it in a room's lobby, under Custom cards.`,
    );
  }

  /** Sends the set to the game's team (§10): exported first, as it would be downloaded. */
  async function onSubmit() {
    if (draft === null) return;
    setStatus("Checking the set…");
    const result = await draftToArchive(draft);
    setStatus("");
    if (!result.success) {
      setDialog(
        <IssuesDialog
          title="Not ready to send"
          issues={result.issues}
          onClose={close}>
          <p>The set can be sent once it has no problem left:</p>
        </IssuesDialog>,
      );
      return;
    }
    setDialog(
      <SubmitDialog
        file={result.file}
        setName={result.manifest.name}
        cardCount={result.manifest.cards.length}
        onCancel={close}
        onSent={() => {
          close();
          setStatus(
            `"${result.manifest.name}" is sent: thank you! The game's team will look at it.`,
          );
        }}
      />,
    );
  }

  const savedText =
    storage === "loading"
      ? ""
      : storage === "unavailable"
        ? "Not saved"
        : saving === "saved"
          ? "Saved"
          : saving === "failed"
            ? "Not saved"
            : "Saving…";

  return (
    <div className="min-h-screen bg-taupe-800 text-white">
      <main className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-8">
        <header className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-2">
            <h1 className="font-main text-4xl">Card maker</h1>
            <span
              className={cn(
                "text-sm",
                savedText === "Saved"
                  ? "text-green-300"
                  : savedText === "Not saved"
                    ? "text-red-300"
                    : "text-taupe-300",
              )}>
              {savedText}
            </span>
          </div>
          <p className="max-w-3xl text-taupe-200">
            Make a custom set: add cards, write their abilities with what the
            game knows how to run, add a finished image of each card and place
            its boxes. The set is saved in this browser as you go. Export it as
            a {CUSTOM_SET_FILE_EXTENSION} file, or upload it from a room's lobby
            with "Upload the card maker's set". Proud of it? Send it to the
            game's team, to have it added to the game.
          </p>
          <div className="flex flex-wrap gap-2">
            <SmallButton onClick={askNewSet}>New set</SmallButton>
            <SmallButton onClick={() => fileInput.current?.click()}>
              Open a {CUSTOM_SET_FILE_EXTENSION} file
            </SmallButton>
            <input
              ref={fileInput}
              type="file"
              accept={`${CUSTOM_SET_FILE_EXTENSION},.zip`}
              className="hidden"
              tabIndex={-1}
              aria-hidden="true"
              onChange={onOpenFile}
            />
            <SmallButton
              onClick={onExport}
              className="bg-amber-300/20 text-amber-100 hover:bg-amber-300/30">
              Export {CUSTOM_SET_FILE_EXTENSION}
              {total > 0 && (
                <span className="sr-only">: {total} problems to fix first</span>
              )}
            </SmallButton>
            <SmallButton onClick={onSubmit}>
              Send to the game
              {total > 0 && (
                <span className="sr-only">: {total} problems to fix first</span>
              )}
            </SmallButton>
          </div>
          <p role="status" className="text-sm text-taupe-200 empty:hidden">
            {status}
          </p>
          {storage === "unavailable" && (
            <p
              role="alert"
              className="rounded-md border border-red-400/70 p-3 text-sm text-red-100">
              Autosave is off: this browser doesn't let the page store data (a
              private window, or site data blocked). The set is lost when the
              page closes, unless you export it; the lobby can't upload it
              either.
            </p>
          )}
          {storage === "ready" && saving === "failed" && (
            <p
              role="alert"
              className="rounded-md border border-red-400/70 p-3 text-sm text-red-100">
              The last changes couldn't be saved ({saveError}). The browser may
              be out of room: export the set to keep it.
            </p>
          )}
        </header>

        <SetFields
          draft={draft}
          issues={setIssuesOnly}
          onChange={changeDraft}
          onToggleLanguage={toggleLanguage}
        />

        <div className="grid items-start gap-8 lg:grid-cols-[18rem_minmax(0,1fr)]">
          <nav
            aria-labelledby={`${ids}-cards`}
            className="flex flex-col gap-3 lg:sticky lg:top-4">
            <h2
              id={`${ids}-cards`}
              className="text-sm text-taupe-300 uppercase">
              Cards ({draft.cards.length}/{CUSTOM_CARD_LIMITS.cardsPerSet})
            </h2>
            {draft.cards.length === 0 ? (
              <p className="text-sm text-taupe-300">
                No card yet: add one below.
              </p>
            ) : (
              <ul className="flex max-h-[60vh] flex-col gap-1 overflow-auto">
                {draft.cards.map((c) => {
                  const count = byCard.get(c.id)?.length ?? 0;
                  const current = c.uid === selected;
                  return (
                    <li key={c.uid}>
                      <button
                        type="button"
                        aria-current={current ? "true" : undefined}
                        onClick={() => select(c.uid)}
                        className={cn(
                          "flex w-full cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-left transition-colors",
                          current
                            ? "bg-amber-300/15 outline-2 outline-amber-300/60"
                            : "hover:bg-taupe-700",
                        )}>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate">{draftCardName(c, draft)}</span>
                          <span className="block truncate text-xs text-taupe-300">
                            {typeLabel(c)}
                          </span>
                        </span>
                        <span
                          className={cn(
                            "shrink-0 rounded-full px-2 text-xs",
                            count > 0
                              ? "bg-red-900/80 text-red-100"
                              : "bg-green-900/60 text-green-200",
                          )}>
                          {count > 0 ? count : "✓"}
                          <span className="sr-only">
                            {count === 0
                              ? ": no problem"
                              : ` problem${count === 1 ? "" : "s"}`}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            <div className="flex items-end gap-2">
              <SelectField
                label="New card's type"
                value={newType}
                options={CARD_TYPES.map((t) => ({
                  value: t.type,
                  label: t.label,
                }))}
                onChange={setNewType}
                className="flex-1"
              />
              <SmallButton
                onClick={addCard}
                disabled={draft.cards.length >= CUSTOM_CARD_LIMITS.cardsPerSet}
                className="mb-0.5">
                Add a card
              </SmallButton>
            </div>
          </nav>

          <div ref={form} className="min-w-0 [&_h2]:outline-none">
            {card ? (
              <CardForm
                draft={draft}
                card={card}
                issues={byCard.get(card.id) ?? []}
                onChange={(update) =>
                  changeDraft((d) => updateCard(d, card.uid, update))
                }
                onDraftChange={changeDraft}
                onDuplicate={() => duplicate(card)}
                onDelete={() => askDelete(card)}
              />
            ) : (
              <p className="text-taupe-300">
                {draft.cards.length === 0
                  ? 'Add a card to start: choose its type, then "Add a card".'
                  : "Choose a card in the list."}
              </p>
            )}
          </div>
        </div>

        <Problems
          draft={draft}
          issues={issues}
          onSelect={(uid) => select(uid, true)}
        />
      </main>
      {dialog}
    </div>
  );
};

/** The set's id, name, author and languages. */
const SetFields = ({
  draft,
  issues,
  onChange,
  onToggleLanguage,
}: {
  draft: Draft;
  /** The set's problems (not a card's). */
  issues: readonly DraftIssue[];
  onChange: (update: (d: Draft) => Draft) => void;
  onToggleLanguage: (lang: CustomLanguage, on: boolean) => void;
}) => {
  const ids = useId();
  const languageIssues = issuesAt(issues, "languages");
  const others = issues.filter(
    (issue) =>
      !SET_FIELDS.some(
        (path) => issue.path === path || issue.path.startsWith(`${path}.`),
      ),
  );
  return (
    <FieldGroup legend="Set" className="rounded-lg bg-taupe-900/40 p-4">
      <div className="grid gap-4 md:grid-cols-3">
        <TextField
          label="Set name"
          value={draft.name}
          issues={issuesAt(issues, "name")}
          onChange={(name) => onChange((d) => ({ ...d, name }))}
        />
        <TextField
          label="Author"
          value={draft.author}
          hint="Optional."
          issues={issuesAt(issues, "author")}
          onChange={(author) => onChange((d) => ({ ...d, author }))}
        />
        <div className="flex items-end gap-2">
          <TextField
            label="Set id"
            value={draft.id}
            className="flex-1"
            hint="Random. Keep it from one version of the set to the next: saved games look for the set by it."
            issues={issuesAt(issues, "id")}
            onChange={(id) =>
              onChange((d) => ({ ...d, id: id.trim().toLowerCase() }))
            }
          />
          <SmallButton
            onClick={() => onChange((d) => ({ ...d, id: randomSetId() }))}
            className="mb-6 shrink-0">
            New id
          </SmallButton>
        </div>
      </div>
      <div
        role="group"
        aria-labelledby={`${ids}-languages`}
        aria-describedby={`${ids}-languages-hint`}
        className="flex flex-col gap-1.5">
        <span id={`${ids}-languages`} className="text-xs text-taupe-300">
          Languages
        </span>
        <div className="flex flex-wrap gap-4">
          {LANGUAGES.map((lang) => {
            // A set keeps one language at least.
            const last =
              draft.languages.length === 1 && draft.languages.includes(lang);
            return (
              <label
                key={lang}
                className={cn(
                  "flex items-center gap-2 text-sm",
                  last ? "text-taupe-300" : "cursor-pointer",
                )}>
                <input
                  type="checkbox"
                  checked={draft.languages.includes(lang)}
                  disabled={last}
                  onChange={(e) => onToggleLanguage(lang, e.target.checked)}
                  className="size-4 accent-amber-400"
                />
                {LANGUAGE_NAMES[lang]}
              </label>
            );
          })}
        </div>
        <SelectField
          label="Main language"
          className="max-w-60"
          value={mainLanguage(draft)}
          options={orderedLanguages(draft.languages).map((lang) => ({
            value: lang,
            label: LANGUAGE_NAMES[lang],
          }))}
          onChange={(lang) =>
            onChange((d) => setMainLanguage(d, lang as CustomLanguage))
          }
        />
        <p id={`${ids}-languages-hint`} className="text-xs text-taupe-400">
          Players whose language the set lacks see its cards in its main
          language. Each language needs, for every card, its name (and quote),
          its own image and its boxes. Abilities are written with the effect
          editor, whatever the languages.
        </p>
        <IssueList issues={languageIssues} />
      </div>
      <IssueList issues={others} />
    </FieldGroup>
  );
};

/** Where in the card a problem is, in words. */
function fieldName(path: string): string {
  const [head, second, third] = path.split(".");
  const lang = (second && LANGUAGE_NAMES[second as CustomLanguage]) || second;
  switch (head) {
    case "i18n":
      return third === "quote" ? `Quote (${lang})` : `Name (${lang})`;
    case "images":
      return `${lang} image`;
    case "boxes":
      return `Boxes (${lang})`;
    case "numberBoxes":
      return `Number boxes (${lang})`;
    case "effectOutcome":
      return "Abilities";
    case "stats":
      return second === "healthPoints"
        ? "Health"
        : second === "attackPoints"
          ? "Attack"
          : second === "evasionPoints"
            ? "Evasion"
            : "Stats";
    case "rewards":
      return "Rewards";
    case "eternalCard":
      return "Starting item";
    case "minimumPlayers":
      return "Minimum players";
    case "count":
      return "Copies";
    case "trinket":
    case "guppy":
    case "eternal":
    case "indomitable":
      return "Tags";
    case "id":
      return "Id";
    case "name":
      return "Set name";
    case "":
    case undefined:
      return "";
    default:
      return head.charAt(0).toUpperCase() + head.slice(1);
  }
}

/** Every problem, by card: what the export waits for. */
const Problems = ({
  draft,
  issues,
  onSelect,
}: {
  draft: Draft;
  issues: readonly DraftIssue[] | null;
  onSelect: (uid: string) => void;
}) => {
  const ids = useId();
  const list = issues ?? [];
  const setLevel = list.filter((issue) => issue.cardId === undefined);
  const cards = draft.cards
    .map((card) => ({
      card,
      issues: list.filter((issue) => issue.cardId === card.id),
    }))
    .filter((entry) => entry.issues.length > 0);
  return (
    <section
      aria-labelledby={`${ids}-title`}
      className="flex flex-col gap-3 rounded-lg bg-taupe-900/40 p-4">
      <h2 id={`${ids}-title`} className="text-sm text-taupe-300 uppercase">
        Problems {issues === null ? "" : `(${list.length})`}
      </h2>
      <p className="text-sm text-taupe-300">
        The export waits until there are none. These are the server's own
        checks. When the set is uploaded, the server also runs every card in a
        test game, which the browser can't do: a card can still be refused then,
        and its message says which ability and why.
      </p>
      {issues !== null && list.length === 0 && (
        <p className="text-green-300">No problem: the set can be exported.</p>
      )}
      {setLevel.length > 0 && (
        <div>
          <p className="font-bold">The set</p>
          <ul className="list-disc pl-5 text-sm text-red-200">
            {setLevel.map((issue, i) => (
              <li key={i}>
                {fieldName(issue.path) && (
                  <span className="text-taupe-300">
                    {fieldName(issue.path)}:{" "}
                  </span>
                )}
                {issue.message}
              </li>
            ))}
          </ul>
        </div>
      )}
      {cards.map(({ card, issues: own }) => (
        <div key={card.uid}>
          <button
            type="button"
            onClick={() => onSelect(card.uid)}
            className="cursor-pointer font-bold text-amber-100 underline decoration-amber-300/50 hover:text-amber-50">
            {draftCardName(card, draft)}
            <span className="sr-only">: open the card</span>
          </button>
          <ul className="list-disc pl-5 text-sm text-red-200">
            {own.map((issue, i) => (
              <li key={i}>
                {fieldName(issue.path) && (
                  <span className="text-taupe-300">
                    {fieldName(issue.path)}:{" "}
                  </span>
                )}
                {issue.message}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
};
