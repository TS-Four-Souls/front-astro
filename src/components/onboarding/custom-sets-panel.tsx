/**
 * Custom sets of the room (CUSTOM_CARDS_PLAN.md §8): the host uploads `.fscards` files, turns sets on and off
 * and removes them; everyone can browse their cards.
 * UI text is English for now: translations of this panel come with M8.
 */
import type { CustomSetIssue } from "@/shared/customCards";
import { CUSTOM_SET_FILE_EXTENSION } from "@/shared/customCards";
import type { Room } from "@/shared/api";
import { cn } from "@/utils/cn";
import { useCustomSets, type LoadedCustomSet } from "@/utils/customCards";
import { uploadCustomSet } from "@/utils/customSetRequests";
import { HotkeyScope } from "@/utils/hotkey";
import { socket } from "@/utils/socket";
import { Fragment, useEffect, useId, useRef, useState } from "react";
import { CardImage } from "../board/card";
import { useToastContext } from "../board/contexts/toast-context";
import { Button } from "../button";
import { useLanguageContext } from "../contexts/language-context";
import { Popup } from "../popup";

export const CustomSetsPanel = ({ room, canEdit }: { room: Room; canEdit: boolean }) => {
  const sets = useCustomSets();
  const { toast } = useToastContext();
  const { translateError } = useLanguageContext();
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [rejected, setRejected] = useState<{ file: string; error: string; issues: CustomSetIssue[] } | null>(null);
  const [viewing, setViewing] = useState<LoadedCustomSet | null>(null);

  /** Uploads a set file, and says how it went: a toast, or why it was refused. */
  async function upload(file: File, name = file.name) {
    const response = await uploadCustomSet(room.id, file);
    if (response.status === 200) {
      toast("success", "Custom set added", "Deck counts were reset to their defaults.");
    } else {
      setRejected({ file: name, error: response.error, issues: response.issues ?? [] });
    }
  }

  async function onFileSelected(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setUploading(true);
    setRejected(null);
    await upload(file);
    setUploading(false);
  }

  /** The set the card maker keeps in this browser (same site, IndexedDB), made into a file and uploaded as one. */
  async function onUploadCardMakerSet() {
    if (uploading) return; // Button doesn't stop clicks when disabled.
    setUploading(true);
    setRejected(null);
    try {
      // Loaded only when used: it brings the effect catalogue along.
      const { loadDraft, draftToArchive } = await import("@/utils/cardMakerDraft");
      const draft = await loadDraft().catch(() => undefined);
      if (draft === undefined) {
        toast("error", "Card maker", "This browser doesn't let the card maker keep a set: export it from the card maker, then add the file.");
        return;
      }
      if (draft === null || draft.cards.length === 0) {
        toast("error", "Card maker", "The card maker has no set in this browser yet: open the card maker to make one.");
        return;
      }
      const name = `The card maker's set (${draft.name.trim() || draft.id})`;
      const archive = await draftToArchive(draft);
      if (!archive.success) {
        setRejected({ file: name, error: "It isn't finished: fix these problems in the card maker.", issues: archive.issues });
        return;
      }
      await upload(archive.file, name);
    } catch (error) {
      console.error("[Custom cards] Could not upload the card maker's set", error);
      toast("error", "Card maker", "The card maker's set could not be read.");
    } finally {
      setUploading(false);
    }
  }

  function setEnabled(setId: string, enabled: boolean) {
    socket.emit("setCustomSetEnabled", { setId, enabled }, (response) => {
      if (response.status !== 200) toast("error", "Custom set", translateError(response.error));
    });
  }

  function remove(setId: string) {
    socket.emit("removeCustomSet", setId, (response) => {
      if (response.status !== 200) toast("error", "Custom set", translateError(response.error));
    });
  }

  if (!canEdit && sets.length === 0) return null;

  return (
    <div className="mb-12">
      <div className="flex items-center justify-between gap-4">
        <h3 className="font-main text-xl font-bold">Custom cards</h3>
        {canEdit && (
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              label={uploading ? "Uploading…" : "Add a custom set"}
              theme="onSpace"
              disabled={uploading}
              onClick={() => input.current?.click()}
            />
            <Button label="Upload the card maker's set" theme="onSpace" disabled={uploading} onClick={onUploadCardMakerSet} />
            <input ref={input} type="file" accept={`${CUSTOM_SET_FILE_EXTENSION},.zip`} className="hidden" onChange={onFileSelected} />
          </div>
        )}
      </div>
      <p className="mt-2 text-sm opacity-80">
        <a href="/card-maker" target="_blank" rel="noopener" className="underline hover:opacity-100">
          Open the card maker
          <span className="sr-only"> (opens in a new tab)</span>
        </a>{" "}
        to make your own cards.
      </p>

      {sets.length > 0 && (
        <ul className="mt-4 flex flex-col gap-3">
          {sets.map((set) => (
            <li key={set.summary.id} className="flex items-center gap-4 rounded-md border border-space-400 p-3">
              <input
                type="checkbox"
                aria-label={`Play with ${set.summary.name}`}
                checked={set.summary.enabled}
                disabled={!canEdit}
                onChange={(e) => setEnabled(set.summary.id, e.target.checked)}
                className="size-5 accent-amber-400"
              />
              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 items-center gap-2">
                  <p className={cn("truncate font-bold", !set.summary.enabled && "opacity-50")}>{set.summary.name}</p>
                  {set.summary.withoutImages && <WithoutImagesLabel />}
                </div>
                <p className="truncate text-sm opacity-70">
                  {set.summary.cardCount} cards
                  {set.summary.author ? ` · by ${set.summary.author}` : ""} · {set.summary.languages.join(", ")}
                </p>
              </div>
              <Button label="View" theme="onSpace" disabled={!set.catalogue} onClick={() => setViewing(set)} />
              {canEdit && <Button label="Remove" theme="onSpace" onClick={() => remove(set.summary.id)} />}
            </li>
          ))}
        </ul>
      )}

      {rejected && (
        <div className="mt-4 rounded-md border border-red-400 p-3 text-sm" role="alert">
          <div className="flex items-start justify-between gap-4">
            <p className="font-bold">
              {rejected.file}: {rejected.error}
            </p>
            <button type="button" className="opacity-70 hover:opacity-100" onClick={() => setRejected(null)} aria-label="Dismiss">
              ✕
            </button>
          </div>
          {rejected.issues.length > 0 && (
            <ul className="mt-2 max-h-48 list-disc overflow-auto pl-5">
              {rejected.issues.map((issue, i) => (
                <li key={i}>
                  {issue.cardId && <span className="font-bold">{issue.cardId}</span>}
                  {issue.path && <span className="opacity-70"> ({issue.path})</span>}: {issue.message}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {viewing && <CustomSetCatalogue set={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
};

/**
 * Asks the host what to do with a save that uses custom sets the room doesn't have, or has in another version
 * (CUSTOM_CARDS_PLAN.md §2.4): play with the save's cards, as text, or cancel to add the sets and load again.
 * Focus goes to the first button, Tab stays in the dialog, and Escape cancels.
 */
export const MissingCustomSetsDialog = ({
  sets,
  onPlayWithoutImages,
  onCancel,
}: {
  sets: { id: string; name: string }[];
  onPlayWithoutImages: () => void;
  onCancel: () => void;
}) => {
  const { t } = useLanguageContext();
  const dialog = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  // Focus on open, and back to where it was on close.
  useEffect(() => {
    const previous = document.activeElement;
    dialog.current?.querySelector("button")?.focus();
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);

  function keepFocusInside(event: React.KeyboardEvent) {
    if (event.key !== "Tab") return;
    const buttons = Array.from(dialog.current?.querySelectorAll("button") ?? []);
    const first = buttons[0];
    const last = buttons.at(-1);
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <Popup onPressBackdrop={onCancel} className="w-[min(90vw,36rem)] p-6">
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        onKeyDown={keepFocusInside}
        className="flex flex-col gap-6">
        <h2 id={titleId} className="font-main text-2xl font-bold">
          {t("startStep.loadButton.label")}
        </h2>
        <div id={descriptionId} className="flex flex-col gap-3 leading-snug">
          <p>
            This game uses custom cards, and some of them weren't found:{" "}
            {sets.map((set, index) => (
              <Fragment key={set.id}>
                {index > 0 && ", "}
                <span className="font-bold">{set.name}</span>
              </Fragment>
            ))}
            . Play without their images?
          </p>
          <p className="text-sm leading-snug text-taupe-300">
            To keep their images, cancel, add these sets under Custom cards, then load the game again.
          </p>
        </div>
        <div className="flex flex-wrap justify-end gap-3">
          <Button label="Play without images" onClick={onPlayWithoutImages} />
          <Button
            label={t("common.cancelButton")}
            onClick={onCancel}
            hotkey="escape"
            hotkeyScope={[HotkeyScope.Popup]}
          />
        </div>
      </div>
    </Popup>
  );
};

/** A set added from a saved game (CUSTOM_CARDS_PLAN.md §2.4): its cards are shown as text. */
const WithoutImagesLabel = () => (
  <span className="shrink-0 rounded-sm bg-space-500 px-1.5 py-0.5 text-xs whitespace-nowrap">From the save, no images</span>
);

/** Every card of a custom set, in the viewer's language or English. */
export const CustomSetCatalogue = ({ set, onClose }: { set: LoadedCustomSet; onClose: () => void }) => {
  const { ts } = useLanguageContext();
  const cards = set.catalogue?.cards ?? [];
  return (
    <Popup onPressBackdrop={onClose} className="max-h-[85vh] w-[min(90vw,1100px)] overflow-auto p-6">
      <div className="mb-4 flex items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <h3 className="font-main text-2xl font-bold">{set.summary.name}</h3>
          {set.summary.withoutImages && <WithoutImagesLabel />}
        </div>
        <Button label="Close" onClick={onClose} />
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-4">
        {cards.map((card) => (
          <figure key={card.slug} className="flex flex-col items-center gap-1">
            <CardImage card={{ slug: card.slug }} sizes="180px" orientation={card.orientation} className="w-full rounded-md" />
            <figcaption className="text-center text-sm">{ts({ key: `cardNames.${card.slug}` })}</figcaption>
          </figure>
        ))}
      </div>
    </Popup>
  );
};
