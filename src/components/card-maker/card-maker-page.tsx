/**
 * The card maker (CUSTOM_CARDS_PLAN.md §5): a custom set built in the browser, card by card, then exported as a
 * `.fscards` file, or uploaded from a room's lobby (it reads the same draft). The draft is saved in IndexedDB after each
 * change (cardMakerDraft.ts), and checked as the server checks uploads (cardMaker.ts).
 * The page is in the player's language (the game's own setting, kept in the browser), its texts under en.json's
 * `cardMaker` keys; a new set starts in that language.
 */
import type { SerializedTranslation } from "@/shared/api";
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
  problemCount,
  randomSetId,
  orderedLanguages,
  removeLanguage,
  setMainLanguage,
  tr,
  typeLabel,
  updateCard,
  validateDraft,
  type Draft,
  type DraftCard,
  type DraftIssue,
} from "@/utils/cardMaker";
import {
  DraftStorageError,
  archiveImageToDraft,
  clearDraft,
  draftToArchive,
  loadDraft,
  onDraftChangedElsewhere,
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
import {
  LanguageProvider,
  useLanguageContext,
} from "../contexts/language-context";
import { CardForm } from "./card-form";
import { ConfirmDialog, Dialog, DialogButton, IssuesDialog } from "./dialog";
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

/** A storage error as shown: ours are translations, the browser's are its own words. */
const errorText = (error: unknown): string | SerializedTranslation =>
  error instanceof DraftStorageError
    ? error.reason
    : error instanceof Error
      ? error.message
      : String(error);
const hasContent = (draft: Draft) =>
  draft.cards.length > 0 || draft.name.trim() !== "";
/** How the dialogs name a set: its name, or its id while it has none. */
const setTitle = (draft: Draft) => draft.name.trim() || draft.id;

/** The page, with the language its texts are in (the effect editor's too). */
export const CardMakerPage = () => (
  <LanguageProvider>
    <CardMaker />
  </LanguageProvider>
);

const CardMaker = () => {
  const { t, ts, translateError, language } = useLanguageContext();
  /** A new set starts in the page's language (all the page's languages are custom sets' languages). */
  const pageLanguage: CustomLanguage = (
    LANGUAGES as readonly string[]
  ).includes(language)
    ? (language as CustomLanguage)
    : "en";
  const ids = useId();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [storage, setStorage] = useState<Storage>("loading");
  const [saving, setSaving] = useState<Saving>("saved");
  const [saveError, setSaveError] = useState<string | SerializedTranslation>(
    "",
  );
  const [selected, setSelected] = useState<string | null>(null);
  const [issues, setIssues] = useState<DraftIssue[] | null>(null);
  const [dialog, setDialog] = useState<ReactNode>(null);
  /** What the page just did (opened a file, exported the set…), translated when shown. */
  const [status, setStatus] = useState<SerializedTranslation | null>(null);
  const [newType, setNewType] = useState<CustomCardType>("loot");
  const lastSaved = useRef<Draft | null>(null);
  /** Another tab saved the set since this one opened it: this one doesn't save over it until it opens that version. */
  const [elsewhere, setElsewhere] = useState(false);
  const stale = useRef(false);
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
        const opened = saved ?? newDraft(pageLanguage);
        setDraft(opened);
        setSelected(opened.cards[0]?.uid ?? null);
        setStorage("ready");
      },
      (error: unknown) => {
        if (cancelled) return;
        console.warn("[Card maker] No storage:", error);
        setDraft(newDraft(pageLanguage));
        setStorage("unavailable");
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  // Another tab saved the set (two tabs open): this one stops saving, or the last to save would win.
  useEffect(
    () =>
      onDraftChangedElsewhere(() => {
        stale.current = true;
        setElsewhere(true);
      }),
    [],
  );
  const openLatest = () =>
    loadDraft().then(
      (saved) => {
        stale.current = false;
        lastSaved.current = saved;
        const opened = saved ?? newDraft(pageLanguage);
        setDraft(opened);
        setSelected((uid) =>
          opened.cards.some((c) => c.uid === uid)
            ? uid
            : (opened.cards[0]?.uid ?? null),
        );
        setElsewhere(false);
        setSaving("saved");
      },
      (error: unknown) => {
        setSaving("failed");
        setSaveError(errorText(error));
      },
    );

  // Saved a moment after each change.
  const persist = useCallback((d: Draft) => {
    if (stale.current) return;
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
    if (
      draft === null ||
      storage !== "ready" ||
      elsewhere ||
      draft === lastSaved.current
    )
      return;
    setSaving("pending");
    const timer = setTimeout(() => persist(draft), SAVE_AFTER);
    return () => clearTimeout(timer);
  }, [draft, storage, elsewhere, persist]);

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
          <h1 className="font-main text-4xl">{t("cardMaker.page.title")}</h1>
          <p className="mt-4 text-taupe-200">{t("cardMaker.page.loading")}</p>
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
        title={t("cardMaker.deleteCard.title", {
          name: draftCardName(target, draft),
        })}
        confirmLabel={t("cardMaker.deleteCard.confirm")}
        onCancel={close}
        onConfirm={() => {
          close();
          const index = draft.cards.findIndex((c) => c.uid === target.uid);
          const neighbour = draft.cards[index + 1] ?? draft.cards[index - 1];
          changeDraft((d) => deleteCard(d, target.uid));
          select(neighbour?.uid ?? null);
        }}>
        <p>{t("cardMaker.deleteCard.body")}</p>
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
      setDraft(newDraft(pageLanguage));
      select(null);
      setStatus(null);
    };
    if (!hasContent(draft)) return start();
    const count = draft.cards.length;
    setDialog(
      <ConfirmDialog
        title={t("cardMaker.newSet.title")}
        confirmLabel={t("cardMaker.newSet.confirm")}
        onCancel={close}
        onConfirm={start}>
        <p>
          {count === 1
            ? t("cardMaker.newSet.bodyOne", { name: setTitle(draft), count })
            : t("cardMaker.newSet.bodyOther", { name: setTitle(draft), count })}
        </p>
      </ConfirmDialog>,
    );
  };

  const toggleLanguage = (lang: CustomLanguage, on: boolean) => {
    if (on) return changeDraft((d) => addLanguage(d, lang));
    if (!languageHasData(draft, lang))
      return changeDraft((d) => removeLanguage(d, lang));
    const name = LANGUAGE_NAMES[lang];
    setDialog(
      <ConfirmDialog
        title={t("cardMaker.removeLanguage.title", { language: name })}
        confirmLabel={t("cardMaker.removeLanguage.confirm", { language: name })}
        onCancel={close}
        onConfirm={() => {
          close();
          changeDraft((d) => removeLanguage(d, lang));
        }}>
        <p>{t("cardMaker.removeLanguage.body", { language: name })}</p>
      </ConfirmDialog>,
    );
  };

  async function onOpenFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setStatus(tr("cardMaker.openFile.opening", { file: file.name }));
    const read = readCustomSetArchiveForEditing(
      new Uint8Array(await file.arrayBuffer()),
    );
    if (!read.success) {
      setStatus(null);
      setDialog(
        <IssuesDialog
          title={t("cardMaker.openFile.failedTitle")}
          issues={read.issues}
          onClose={close}>
          <p>{t("cardMaker.openFile.failedBody", { file: file.name })}</p>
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
    setStatus(null);
    const open = () => {
      const { draft: next, notes } = manifestToDraft(read.manifest, opened);
      setDraft(next);
      select(next.cards[0]?.uid ?? null);
      const found = [...read.issues, ...notes];
      setStatus(tr("cardMaker.openFile.opened", { file: file.name }));
      setDialog(
        found.length === 0 ? null : (
          <IssuesDialog
            title={t("cardMaker.openFile.openedTitle", { file: file.name })}
            issues={found}
            onClose={close}>
            <p>{t("cardMaker.openFile.openedBody")}</p>
          </IssuesDialog>
        ),
      );
    };
    // The draft as it is now, after reading the file.
    const current = latest.current;
    if (current === null || !hasContent(current)) return open();
    const count = current.cards.length;
    const replaced = { file: file.name, name: setTitle(current), count };
    setDialog(
      <ConfirmDialog
        title={t("cardMaker.openFile.replaceTitle")}
        confirmLabel={t("cardMaker.openFile.replaceConfirm")}
        onCancel={close}
        onConfirm={() => {
          close();
          open();
        }}>
        <p>
          {count === 1
            ? t("cardMaker.openFile.replaceBodyOne", replaced)
            : t("cardMaker.openFile.replaceBodyOther", replaced)}
        </p>
      </ConfirmDialog>,
    );
  }

  async function onExport() {
    if (draft === null) return;
    setStatus(tr("cardMaker.export.exporting"));
    const result = await draftToArchive(draft);
    if (!result.success) {
      setStatus(null);
      setDialog(
        <IssuesDialog
          title={t("cardMaker.export.failedTitle")}
          issues={result.issues}
          onClose={close}>
          <p>{t("cardMaker.export.failedBody")}</p>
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
      tr("cardMaker.export.done", {
        file: result.file.name,
        size: (result.file.size / 1024 / 1024).toFixed(1),
      }),
    );
  }

  /** Sends the set to the game's team (§10): exported first, as it would be downloaded. */
  async function onSubmit() {
    if (draft === null) return;
    setStatus(tr("cardMaker.submit.checking"));
    const result = await draftToArchive(draft);
    setStatus(null);
    if (!result.success) {
      setDialog(
        <IssuesDialog
          title={t("cardMaker.submit.failedTitle")}
          issues={result.issues}
          onClose={close}>
          <p>{t("cardMaker.submit.failedBody")}</p>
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
            tr("cardMaker.submit.sent", { name: result.manifest.name }),
          );
        }}
      />,
    );
  }

  /** Whether the set is saved: nothing said while the storage opens. */
  const saveState =
    storage === "loading"
      ? undefined
      : storage === "unavailable" || saving === "failed"
        ? "notSaved"
        : saving === "saved"
          ? "saved"
          : "saving";
  const problemsFirst =
    total === 1
      ? t("cardMaker.toolbar.problemsFirstOne", { count: total })
      : t("cardMaker.toolbar.problemsFirstOther", { count: total });

  return (
    <div className="min-h-screen bg-taupe-800 text-white">
      <main className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-8">
        <header className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-2">
            <h1 className="font-main text-4xl">{t("cardMaker.page.title")}</h1>
            <span
              className={cn(
                "text-sm",
                saveState === "saved"
                  ? "text-green-300"
                  : saveState === "notSaved"
                    ? "text-red-300"
                    : "text-taupe-300",
              )}>
              {saveState && t(`cardMaker.page.${saveState}`)}
            </span>
          </div>
          <p className="max-w-3xl text-taupe-200">
            {t("cardMaker.page.intro", {
              extension: CUSTOM_SET_FILE_EXTENSION,
            })}
          </p>
          <div className="flex flex-wrap gap-2">
            <SmallButton onClick={askNewSet}>
              {t("cardMaker.toolbar.newSet")}
            </SmallButton>
            <SmallButton onClick={() => fileInput.current?.click()}>
              {t("cardMaker.toolbar.open", {
                extension: CUSTOM_SET_FILE_EXTENSION,
              })}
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
              {t("cardMaker.toolbar.export", {
                extension: CUSTOM_SET_FILE_EXTENSION,
              })}
              {total > 0 && <span className="sr-only">{problemsFirst}</span>}
            </SmallButton>
            <SmallButton onClick={onSubmit}>
              {t("cardMaker.toolbar.submit")}
              {total > 0 && <span className="sr-only">{problemsFirst}</span>}
            </SmallButton>
          </div>
          <p role="status" className="text-sm text-taupe-200 empty:hidden">
            {status && ts(status)}
          </p>
          {storage === "unavailable" && (
            <p
              role="alert"
              className="rounded-md border border-red-400/70 p-3 text-sm text-red-100">
              {t("cardMaker.page.noStorage")}
            </p>
          )}
          {storage === "ready" && saving === "failed" && (
            <p
              role="alert"
              className="rounded-md border border-red-400/70 p-3 text-sm text-red-100">
              {t("cardMaker.page.saveFailed", {
                error: translateError(saveError),
              })}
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
              {t("cardMaker.cards.heading", {
                count: draft.cards.length,
                max: CUSTOM_CARD_LIMITS.cardsPerSet,
              })}
            </h2>
            {draft.cards.length === 0 ? (
              <p className="text-sm text-taupe-300">
                {t("cardMaker.cards.empty")}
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
                          <span className="block truncate">
                            {draftCardName(c, draft)}
                          </span>
                          <span className="block truncate text-xs text-taupe-300">
                            {translateError(typeLabel(c))}
                          </span>
                        </span>
                        <span
                          className={cn(
                            "shrink-0 rounded-full px-2 text-xs",
                            count > 0
                              ? "bg-red-900/80 text-red-100"
                              : "bg-green-900/60 text-green-200",
                          )}>
                          <span aria-hidden="true">
                            {count > 0 ? count : "✓"}
                          </span>
                          <span className="sr-only">
                            {ts(problemCount(count))}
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
                label={t("cardMaker.cards.newType")}
                value={newType}
                options={CARD_TYPES.map((type) => ({
                  value: type.type,
                  label: ts(type.label),
                }))}
                onChange={setNewType}
                className="flex-1"
              />
              <SmallButton
                onClick={addCard}
                disabled={draft.cards.length >= CUSTOM_CARD_LIMITS.cardsPerSet}
                className="mb-0.5">
                {t("cardMaker.cards.add")}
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
                  ? t("cardMaker.cards.startHint")
                  : t("cardMaker.cards.chooseHint")}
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
      {elsewhere && (
        <Dialog
          title={t("cardMaker.otherTab.title")}
          onCancel={() => {}}
          actions={
            <DialogButton onClick={openLatest}>
              {t("cardMaker.otherTab.open")}
            </DialogButton>
          }>
          <p>{t("cardMaker.otherTab.body")}</p>
        </Dialog>
      )}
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
  const { t, ts } = useLanguageContext();
  const ids = useId();
  const languageIssues = issuesAt(issues, "languages");
  const others = issues.filter(
    (issue) =>
      !SET_FIELDS.some(
        (path) => issue.path === path || issue.path.startsWith(`${path}.`),
      ),
  );
  return (
    <FieldGroup
      legend={t("cardMaker.set.legend")}
      className="rounded-lg bg-taupe-900/40 p-4">
      <div className="grid gap-4 md:grid-cols-3">
        <TextField
          label={t("cardMaker.set.name")}
          value={draft.name}
          issues={issuesAt(issues, "name")}
          onChange={(name) => onChange((d) => ({ ...d, name }))}
        />
        <TextField
          label={t("cardMaker.set.author")}
          value={draft.author}
          hint={t("cardMaker.common.optional")}
          issues={issuesAt(issues, "author")}
          onChange={(author) => onChange((d) => ({ ...d, author }))}
        />
        <div className="flex items-end gap-2">
          <TextField
            label={t("cardMaker.set.id")}
            value={draft.id}
            className="flex-1"
            hint={t("cardMaker.set.idHint")}
            issues={issuesAt(issues, "id")}
            onChange={(id) =>
              onChange((d) => ({ ...d, id: id.trim().toLowerCase() }))
            }
          />
          <SmallButton
            onClick={() => onChange((d) => ({ ...d, id: randomSetId() }))}
            className="mb-6 shrink-0">
            {t("cardMaker.set.newId")}
          </SmallButton>
        </div>
      </div>
      <div
        role="group"
        aria-labelledby={`${ids}-languages`}
        aria-describedby={`${ids}-languages-hint`}
        className="flex flex-col gap-1.5">
        <span id={`${ids}-languages`} className="text-xs text-taupe-300">
          {t("cardMaker.set.languages")}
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
                {ts(LANGUAGE_NAMES[lang])}
              </label>
            );
          })}
        </div>
        <SelectField
          label={t("cardMaker.set.mainLanguage")}
          className="max-w-60"
          value={mainLanguage(draft)}
          options={orderedLanguages(draft.languages).map((lang) => ({
            value: lang,
            label: ts(LANGUAGE_NAMES[lang]),
          }))}
          onChange={(lang) =>
            onChange((d) => setMainLanguage(d, lang as CustomLanguage))
          }
        />
        <p id={`${ids}-languages-hint`} className="text-xs text-taupe-400">
          {t("cardMaker.set.languagesHint")}
        </p>
        <IssueList issues={languageIssues} />
      </div>
      <IssueList issues={others} />
    </FieldGroup>
  );
};

/** Where in the card a problem is, in words: a translation, or the manifest's own field name; undefined for none. */
function fieldName(path: string): SerializedTranslation | string | undefined {
  const [head, second, third] = path.split(".");
  const language: SerializedTranslation | string =
    (second && LANGUAGE_NAMES[second as CustomLanguage]) || (second ?? "");
  switch (head) {
    case "i18n":
      return third === "quote"
        ? tr("cardMaker.fields.quoteIn", { language })
        : tr("cardMaker.fields.nameIn", { language });
    case "images":
      return tr("cardMaker.fields.imageIn", { language });
    case "boxes":
      return tr("cardMaker.fields.boxesIn", { language });
    case "numberBoxes":
      return tr("cardMaker.fields.numberBoxesIn", { language });
    case "effectOutcome":
      return tr("cardMaker.fields.abilities");
    case "stats":
      return second === "healthPoints"
        ? tr("cardMaker.fields.health")
        : second === "attackPoints"
          ? tr("cardMaker.fields.attack")
          : second === "evasionPoints"
            ? tr("cardMaker.fields.evasion")
            : tr("cardMaker.fields.stats");
    case "rewards":
      return tr("cardMaker.fields.rewards");
    case "eternalCard":
      return tr("cardMaker.fields.startingItem");
    case "minimumPlayers":
      return tr("cardMaker.fields.minimumPlayers");
    case "count":
      return tr("cardMaker.fields.copies");
    case "trinket":
    case "guppy":
    case "eternal":
    case "indomitable":
      return tr("cardMaker.fields.tags");
    case "id":
      return tr("cardMaker.fields.id");
    case "name":
      return tr("cardMaker.set.name");
    case "author":
      return tr("cardMaker.set.author");
    case "languages":
      return tr("cardMaker.set.languages");
    case "type":
      return tr("cardMaker.card.type");
    case "subtype":
      return tr("cardMaker.card.subtype");
    case "":
    case undefined:
      return undefined;
    default:
      return head.charAt(0).toUpperCase() + head.slice(1);
  }
}

/** A problem in the list of problems: where it is, then what it is. */
const ProblemItem = ({ issue }: { issue: DraftIssue }) => {
  const { t, translateError } = useLanguageContext();
  const field = fieldName(issue.path);
  return (
    <li>
      {field !== undefined && (
        <span className="text-taupe-300">
          {t("cardMaker.problems.fieldLabel", {
            field: translateError(field),
          })}{" "}
        </span>
      )}
      {translateError(issue.message)}
    </li>
  );
};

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
  const { t } = useLanguageContext();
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
        {issues === null
          ? t("cardMaker.problems.title")
          : t("cardMaker.problems.titleCount", { count: list.length })}
      </h2>
      <p className="text-sm text-taupe-300">{t("cardMaker.problems.intro")}</p>
      {issues !== null && list.length === 0 && (
        <p className="text-green-300">{t("cardMaker.problems.none")}</p>
      )}
      {setLevel.length > 0 && (
        <div>
          <p className="font-bold">{t("cardMaker.problems.theSet")}</p>
          <ul className="list-disc pl-5 text-sm text-red-200">
            {setLevel.map((issue, i) => (
              <ProblemItem key={i} issue={issue} />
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
            <span className="sr-only">{t("cardMaker.problems.openCard")}</span>
          </button>
          <ul className="list-disc pl-5 text-sm text-red-200">
            {own.map((issue, i) => (
              <ProblemItem key={i} issue={issue} />
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
};
