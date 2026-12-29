/**
 * The card maker's dialogs, as MissingCustomSetsDialog does them: focus goes to the first button (or the one given),
 * Tab stays in the dialog, Escape and the backdrop cancel, and focus goes back where it was on close.
 */
import type { CustomSetIssue } from "@/shared/customCards";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { cn } from "@/utils/cn";
import { Popup } from "../popup";

const FOCUSABLE =
  "button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])";

export const Dialog = ({
  title,
  children,
  actions,
  onCancel,
  className,
}: {
  title: string;
  children: ReactNode;
  /** The buttons, the first one focused. */
  actions: ReactNode;
  onCancel: () => void;
  className?: string;
}) => {
  const dialog = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const previous = document.activeElement;
    dialog.current
      ?.querySelector<HTMLElement>("[data-actions] button")
      ?.focus();
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus();
    };
  }, []);

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onCancel();
      return;
    }
    if (event.key !== "Tab") return;
    const focusable = Array.from(
      dialog.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [],
    );
    const first = focusable[0];
    const last = focusable.at(-1);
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
    <Popup
      onPressBackdrop={onCancel}
      className={className ?? "w-[min(90vw,36rem)] p-6"}>
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        onKeyDown={onKeyDown}
        className="flex min-h-0 flex-col gap-5">
        <h2 id={titleId} className="font-main text-2xl font-bold">
          {title}
        </h2>
        <div
          id={descriptionId}
          className="flex min-h-0 flex-col gap-3 overflow-auto leading-snug">
          {children}
        </div>
        <div data-actions className="flex flex-wrap justify-end gap-3">
          {actions}
        </div>
      </div>
    </Popup>
  );
};

/** Asks before something that can't be undone. */
export const ConfirmDialog = ({
  title,
  children,
  confirmLabel,
  onConfirm,
  onCancel,
}: {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}) => (
  <Dialog
    title={title}
    onCancel={onCancel}
    actions={
      <>
        <DialogButton onClick={onCancel}>Cancel</DialogButton>
        <DialogButton onClick={onConfirm} className="bg-red-800">
          {confirmLabel}
        </DialogButton>
      </>
    }>
    {children}
  </Dialog>
);

/** A message with a list of problems (a file that can't be opened, an export that waits). */
export const IssuesDialog = ({
  title,
  children,
  issues,
  onClose,
}: {
  title: string;
  children?: ReactNode;
  issues: readonly CustomSetIssue[];
  onClose: () => void;
}) => (
  <Dialog
    title={title}
    onCancel={onClose}
    className="w-[min(90vw,44rem)] p-6"
    actions={<DialogButton onClick={onClose}>Close</DialogButton>}>
    {children}
    {issues.length > 0 && <IssueItems issues={issues} />}
  </Dialog>
);

/** Problems, grouped by card. */
export const IssueItems = ({
  issues,
}: {
  issues: readonly CustomSetIssue[];
}) => {
  const groups = new Map<string, CustomSetIssue[]>();
  for (const issue of issues) {
    const key = issue.cardId ?? "";
    groups.set(key, [...(groups.get(key) ?? []), issue]);
  }
  return (
    <ul className="flex flex-col gap-2 text-sm">
      {[...groups].map(([cardId, list]) => (
        <li key={cardId}>
          <p className="font-bold">
            {cardId === "" ? "The set" : `Card "${cardId}"`}
          </p>
          <ul className="list-disc pl-5">
            {list.map((issue, i) => (
              <li key={i}>
                {issue.path && (
                  <span className="text-taupe-300">{issue.path}: </span>
                )}
                {issue.message}
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
};

/**
 * A dialog's button, with the look of `Button` (../button.tsx). Not that component: it brings the language context and,
 * through it, the game's socket, which this standalone page doesn't need; and it keeps the focus where it is.
 */
export const DialogButton = ({
  onClick,
  className,
  disabled,
  children,
}: {
  onClick: () => void;
  className?: string;
  disabled?: boolean;
  children: ReactNode;
}) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className={cn(
      "flex shrink-0 cursor-pointer place-content-center place-items-center gap-2 rounded-md bg-taupe-600 px-4 py-2 font-main text-white uppercase shadow-2xl inset-shadow-xs shadow-taupe-950/10 inset-shadow-taupe-100/10 transition-[filter] hover:brightness-120 active:brightness-150 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:brightness-100",
      className,
    )}>
    {children}
  </button>
);
