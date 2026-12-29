/**
 * Sends the card maker's set to the admins, to be added to the official game (CUSTOM_CARDS_PLAN.md §10, M10).
 * The set is exported first (no problem left): this dialog gets its file.
 */
import type { SerializedTranslation } from "@/shared/api";
import { CUSTOM_CARD_LIMITS } from "@/shared/customCards";
import type { DraftIssue } from "@/utils/cardMaker";
import { submitCustomSet } from "@/utils/customSetSubmit";
import { useId, useState } from "react";
import { useLanguageContext } from "../contexts/language-context";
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
  const { t, translateError } = useLanguageContext();
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [sending, setSending] = useState(false);
  /** The server's refusal (a plain string or a translation), null before. */
  const [error, setError] = useState<string | SerializedTranslation | null>(
    null,
  );
  const [issues, setIssues] = useState<DraftIssue[]>([]);
  const consentId = useId();

  const ready =
    consent &&
    message.trim() !== "" &&
    message.length <= MAX_MESSAGE &&
    !sending;
  const missing = !consent
    ? t("cardMaker.submit.tickFirst")
    : message.trim() === ""
      ? t("cardMaker.submit.writeFirst")
      : "";
  const size = (file.size / 1024 / 1024).toFixed(1);

  async function send() {
    if (!ready) return;
    setSending(true);
    setError(null);
    setIssues([]);
    const response = await submitCustomSet(file, { message, email });
    setSending(false);
    if (response.status === 200) return onSent();
    setError(response.error);
    setIssues(response.issues ?? []);
  }

  return (
    <Dialog
      title={t("cardMaker.submit.title")}
      onCancel={onCancel}
      className="w-[min(90vw,40rem)] p-6"
      actions={
        <>
          <DialogButton onClick={onCancel}>
            {t("common.cancelButton")}
          </DialogButton>
          <DialogButton
            onClick={send}
            disabled={!ready}
            className="bg-amber-700">
            {sending
              ? t("cardMaker.submit.sending")
              : t("cardMaker.submit.send")}
          </DialogButton>
        </>
      }>
      <p>
        {cardCount === 1
          ? t("cardMaker.submit.introOne", {
              name: setName,
              count: cardCount,
              size,
            })
          : t("cardMaker.submit.introOther", {
              name: setName,
              count: cardCount,
              size,
            })}
      </p>
      <TextField
        label={t("cardMaker.submit.message")}
        value={message}
        onChange={setMessage}
        multiline
        maxLength={MAX_MESSAGE}
        hint={t("cardMaker.submit.messageHint", {
          length: message.length,
          max: MAX_MESSAGE,
        })}
      />
      <TextField
        label={t("cardMaker.submit.email")}
        value={email}
        onChange={setEmail}
        maxLength={254}
        hint={t("cardMaker.submit.emailHint")}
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
        <span>{t("cardMaker.submit.consent")}</span>
      </label>
      <p role="status" className="text-sm text-taupe-300 empty:hidden">
        {sending
          ? t("cardMaker.submit.sending")
          : !ready && error === null
            ? missing
            : ""}
      </p>
      {error !== null && (
        <div
          role="alert"
          className="flex flex-col gap-2 rounded-md border border-red-400/70 p-3 text-sm text-red-100">
          <p>{translateError(error)}</p>
          {issues.length > 0 && <IssueItems issues={issues} />}
        </div>
      )}
    </Dialog>
  );
};
