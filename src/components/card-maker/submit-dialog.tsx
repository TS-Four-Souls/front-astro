/**
 * Sends the card maker's set to the admins, to be added to the official game (CUSTOM_CARDS_PLAN.md §10, M10).
 * The set is exported first (no problem left): this dialog gets its file.
 */
import { CUSTOM_CARD_LIMITS, type CustomSetIssue } from "@/shared/customCards";
import { submitCustomSet } from "@/utils/customSetSubmit";
import { useId, useState } from "react";
import { Dialog, DialogButton, IssueItems } from "./dialog";
import { TextField } from "./fields";

const MAX_MESSAGE = CUSTOM_CARD_LIMITS.submission.messageLength;

export const SubmitDialog = ({
  file,
  setName,
  cardCount,
  onSent,
  onCancel,
}: {
  file: File;
  setName: string;
  cardCount: number;
  /** Called once the server has the set: the dialog is closed by its parent. */
  onSent: () => void;
  onCancel: () => void;
}) => {
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [issues, setIssues] = useState<CustomSetIssue[]>([]);
  const consentId = useId();

  const ready =
    consent &&
    message.trim() !== "" &&
    message.length <= MAX_MESSAGE &&
    !sending;
  const missing = !consent
    ? "Tick the box first."
    : message.trim() === ""
      ? "Write a message first."
      : "";

  async function send() {
    if (!ready) return;
    setSending(true);
    setError("");
    setIssues([]);
    const response = await submitCustomSet(file, { message, email });
    setSending(false);
    if (response.status === 200) return onSent();
    setError(response.error);
    setIssues(response.issues ?? []);
  }

  return (
    <Dialog
      title="Send to the game"
      onCancel={onCancel}
      className="w-[min(90vw,40rem)] p-6"
      actions={
        <>
          <DialogButton onClick={onCancel}>Cancel</DialogButton>
          <DialogButton
            onClick={send}
            disabled={!ready}
            className="bg-amber-700">
            {sending ? "Sending…" : "Send"}
          </DialogButton>
        </>
      }>
      <p>
        Send "{setName}" ({cardCount} card{cardCount === 1 ? "" : "s"},{" "}
        {(file.size / 1024 / 1024).toFixed(1)} MB) to the game's team. If they
        like it, its cards become official cards, for every player, in every
        room. They may change their text or boxes to fit the other cards.
      </p>
      <TextField
        label="Message (required)"
        value={message}
        onChange={setMessage}
        multiline
        maxLength={MAX_MESSAGE}
        hint={`What is the set, who made the cards and their images. ${message.length}/${MAX_MESSAGE}`}
      />
      <TextField
        label="Email (optional)"
        value={email}
        onChange={setEmail}
        maxLength={254}
        hint="To answer you. It is only seen by the game's team."
      />
      <label
        htmlFor={consentId}
        className="flex cursor-pointer items-start gap-2 text-sm">
        <input
          id={consentId}
          type="checkbox"
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
          className="mt-0.5 size-4 shrink-0 accent-amber-400"
        />
        <span>
          I made these cards and their images, or may share them, and I agree
          that they are added to the game, free, for everyone to play.
        </span>
      </label>
      <p role="status" className="text-sm text-taupe-300 empty:hidden">
        {sending ? "Sending…" : !ready && error === "" ? missing : ""}
      </p>
      {error !== "" && (
        <div
          role="alert"
          className="flex flex-col gap-2 rounded-md border border-red-400/70 p-3 text-sm text-red-100">
          <p>{error}</p>
          {issues.length > 0 && <IssueItems issues={issues} />}
        </div>
      )}
    </Dialog>
  );
};
