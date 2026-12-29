import { useLanguageContext } from "@/components/contexts/language-context";
import type { CardKind } from "@/shared/effectCatalogue";
import { suggest, type Suggestion } from "@/shared/effectEditor";
import { cn } from "@/utils/cn";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { caretPosition } from "./caret";

/** The most suggestions listed at once: the rest come as more is typed. */
const SHOWN = 150;
const MENU_WIDTH = 448;
/** How long the count of suggestions waits to be read out: once typing pauses, not at each key. */
const SAY_AFTER = 600;

/** The effects' categories (the catalogue's leaves), named by effectEditor.field.categories. */
const CATEGORIES = [
  "coins",
  "combat",
  "counters",
  "damage",
  "dice",
  "items",
  "loot",
  "other",
  "players",
  "souls",
  "stack",
] as const;
const isCategory = (detail: string): detail is (typeof CATEGORIES)[number] =>
  (CATEGORIES as readonly string[]).includes(detail);

/** What the catalogue's numbers count, named by effectEditor.field.units. */
const UNITS = [
  "atk",
  "cards",
  "coins",
  "counters",
  "damage",
  "dc",
  "dice",
  "hp",
  "items",
  "level",
  "loot",
  "number",
  "souls",
  "times",
  "treasure",
] as const;
const isUnit = (what: string): what is (typeof UNITS)[number] =>
  (UNITS as readonly string[]).includes(what);

/** At the end of the text or of a line: where suggestions open as one types. */
const atLineEnd = (text: string, position: number) =>
  /^[ \t]*(\n|$)/.test(text.slice(position));

/** Tall enough for all its lines: it has no scrollbar. */
const grow = (el: HTMLTextAreaElement) => {
  el.style.height = "auto";
  el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
};

/** Writes over a part of the text as typing does, so that Ctrl+Z takes it back. False where the browser can't. */
const typeOver = (
  el: HTMLTextAreaElement,
  from: number,
  to: number,
  text: string,
): boolean => {
  if (typeof document.execCommand !== "function") return false;
  el.focus();
  el.setSelectionRange(from, to);
  try {
    return document.execCommand("insertText", false, text);
  } catch {
    return false;
  }
};

interface AbilityFieldProps {
  text: string;
  /** The kind of card the ability is read as. */
  kind: CardKind;
  onChange: (text: string) => void;
  /** Where the text stops being one of the catalogue's, to underline from there. */
  invalidFrom?: number;
  autoFocus?: boolean;
  /** The textarea's id, for the label that names it ("Ability" without one). */
  id?: string;
  /** The id of what says how the ability reads. */
  describedBy?: string;
}

/** Where to go with Tab after a suggestion with numbers is inserted: its next numbers, then its end. */
interface Stops {
  stops: [number, number][];
  /** The text's length when they were placed: what changed since is before them. */
  length: number;
}

export const AbilityField = ({
  text,
  kind,
  onChange,
  invalidFrom,
  autoFocus,
  id,
  describedBy,
}: AbilityFieldProps) => {
  const { t, translateError } = useLanguageContext();
  const area = useRef<HTMLTextAreaElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const listId = useId();
  const optionId = (i: number) => `${listId}-${i}`;
  const aboutId = `${listId}-about`;
  const [selection, setSelection] = useState<[number, number]>([
    text.length,
    text.length,
  ]);
  const [focused, setFocused] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [place, setPlace] = useState<{
    top: number;
    left: number;
    width: number;
  } | null>(null);
  /** The textarea's width: its lines wrap anew when it changes. */
  const [width, setWidth] = useState(0);
  /** What the live region reads out: how many suggestions there are. */
  const [said, setSaid] = useState("");
  const select = useRef<[number, number] | null>(null);
  const stops = useRef<Stops | null>(null);
  // Focus from a click: the start of an empty ability is shown then, not when Tab goes through.
  const pointer = useRef(false);
  // A suggestion going in through the browser's editing: insert() has set what follows.
  const inserting = useRef(false);

  const cursor = selection[1];
  const visible = open && focused && selection[0] === selection[1];
  const found = useMemo(
    () => (visible ? suggest(text, cursor, kind) : []),
    [visible, text, cursor, kind],
  );
  const suggestions = useMemo(() => found.slice(0, SHOWN), [found]);
  const firstMisfit = suggestions.findIndex((s) => s.issue !== undefined);
  /** The menu is drawn, with options in it or with a word that there are none. */
  const shown = visible && place !== null;
  const listed = shown && suggestions.length > 0;
  const chosen = listed ? suggestions[active] : undefined;

  // The selection to put back once the new text is in the textarea.
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    grow(el);
    if (select.current) {
      el.setSelectionRange(...select.current);
      setSelection(select.current);
      select.current = null;
    }
  }, [text]);

  // Narrower or wider, the text wraps on more or fewer lines.
  useLayoutEffect(() => {
    if (area.current && width > 0) grow(area.current);
  }, [width]);

  useLayoutEffect(() => {
    const el = area.current;
    if (!visible || !el) return setPlace(null);
    const at = caretPosition(el, cursor);
    const room = el.parentElement?.clientWidth ?? el.clientWidth;
    const menuWidth = Math.min(MENU_WIDTH, room);
    setPlace({
      top: el.offsetTop + at.top + at.height + 4,
      left: Math.max(0, Math.min(el.offsetLeft + at.left, room - menuWidth)),
      width: menuWidth,
    });
  }, [visible, cursor, text, width]);

  useEffect(() => {
    const el = area.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    // Only its width counts: its height is the one grow() sets, and the same width changes nothing.
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(entry.contentRect.width);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => setActive(0), [suggestions]);

  useEffect(() => {
    menu.current
      ?.querySelector(`[data-index="${active}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [active]);

  // Read out once the count settles; emptied when the menu closes, so that it is read again when it opens.
  const many = shown ? suggestions.length : -1;
  const total = found.length;
  useEffect(() => {
    if (many < 0) return setSaid("");
    const timer = setTimeout(
      () =>
        setSaid(
          many === 0
            ? t("effectEditor.field.said.none")
            : total > many
              ? t("effectEditor.field.said.firstListed", { total, count: many })
              : many === 1
                ? t("effectEditor.field.said.one", { count: many })
                : t("effectEditor.field.said.other", { count: many }),
        ),
      SAY_AFTER,
    );
    return () => clearTimeout(timer);
  }, [many, total]);

  const readSelection = () => {
    const el = area.current;
    if (el) setSelection([el.selectionStart, el.selectionEnd]);
  };

  /** Opens the list at the caret: at the end of what is selected, at the end of the text if the field had no focus. */
  const openHere = () => {
    const el = area.current;
    if (!el) return;
    let at =
      el.selectionDirection === "backward" ? el.selectionStart : el.selectionEnd;
    if (document.activeElement !== el) {
      el.focus();
      at = el.value.length;
    }
    el.setSelectionRange(at, at);
    setSelection([at, at]);
    stops.current = null;
    setOpen(true);
  };

  const insert = (s: Suggestion) => {
    // Before a space already there: without its own (no "you may  loot 1").
    const written = /^\s/.test(text.slice(cursor)) ? s.insert.replace(/ $/, "") : s.insert;
    const next = text.slice(0, s.from) + written + text.slice(cursor);
    const end = s.from + written.length;
    const numbers = s.numbers.map(
      ([a, b]) => [s.from + a, s.from + b] as [number, number],
    );
    if (numbers.length > 0) {
      // Its first number selected, to type over; Tab goes to the next one, then to its end.
      select.current = numbers[0]!;
      stops.current = {
        stops: [...numbers.slice(1), [end, end]],
        length: next.length,
      };
      setOpen(false);
    } else {
      select.current = [end, end];
      stops.current = null;
      setOpen(true);
    }
    const el = area.current;
    if (next === text) {
      // The same text: no new render puts the selection back.
      el?.setSelectionRange(...select.current);
      setSelection(select.current);
      select.current = null;
      return;
    }
    // As if typed, for Ctrl+Z: its input event passes the text on, and the new render puts the selection back.
    inserting.current = true;
    const typed = el !== null && typeOver(el, s.from, cursor, written);
    // The input event clears it once the text is passed on.
    const passed = !inserting.current;
    inserting.current = false;
    if (!typed || !passed || el.value !== next) onChange(next);
  };

  const nextStop = () => {
    const el = area.current;
    const at = stops.current;
    if (!el || !at) return false;
    const shift = text.length - at.length;
    const [stop, ...rest] = at.stops.map(
      ([a, b]) => [a + shift, b + shift] as [number, number],
    );
    if (!stop) return false;
    el.setSelectionRange(...stop);
    setSelection(stop);
    stops.current = rest.length > 0 ? { stops: rest, length: text.length } : null;
    if (rest.length === 0) setOpen(true);
    return true;
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.altKey && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      // The combobox keys: Alt+↓ opens the list (Ctrl+Space never reaches a page on a Mac), Alt+↑ closes it.
      if (e.key === "ArrowDown") {
        e.preventDefault();
        openHere();
      } else if (visible) {
        e.preventDefault();
        setOpen(false);
      }
      return;
    }
    if (["ArrowLeft", "ArrowRight", "Home", "End", "PageUp", "PageDown"].includes(e.key)) {
      // The caret moves away: what was suggested was for where it was.
      setOpen(false);
      stops.current = null;
      return;
    }
    if (e.key === " " && e.ctrlKey) {
      e.preventDefault();
      openHere();
      return;
    }
    if (visible && suggestions.length > 0) {
      const count = suggestions.length;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActive((a) => (a + 1) % count);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setActive((a) => (a - 1 + count) % count);
        return;
      }
      if ((e.key === "Enter" || e.key === "Tab") && !e.shiftKey) {
        e.preventDefault();
        const chosen = suggestions[active];
        if (chosen) insert(chosen);
        return;
      }
    }
    if (e.key === "Escape") {
      stops.current = null;
      if (visible) {
        e.preventDefault();
        setOpen(false);
      }
      return;
    }
    if (e.key === "Tab" && !e.shiftKey && stops.current && nextStop())
      e.preventDefault();
  };

  /** What the chosen suggestion's numbers are, and how many official abilities have it. */
  const about = (s: Suggestion) => {
    const numbers = (s.slots ?? []).map(([min, max, what]) => {
      const unit = isUnit(what) ? t(`effectEditor.field.units.${what}`) : what;
      return min === max
        ? t("effectEditor.field.slot", { min, unit })
        : t("effectEditor.field.slotRange", { min, max, unit });
    });
    const official =
      s.official <= 0
        ? t("effectEditor.field.officialNone")
        : s.official === 1
          ? t("effectEditor.field.officialOne", { count: s.official })
          : t("effectEditor.field.officialOther", { count: s.official });
    return numbers.length > 0
      ? `${t("effectEditor.field.numbers", { numbers: numbers.join(", ") })} ${official}`
      : official;
  };

  // Red where the text stops being the catalogue's, amber while it is only unfinished.
  const wrong = invalidFrom !== undefined && text.slice(invalidFrom).trim() !== "";
  const unfinished = invalidFrom !== undefined && text.trim() !== "";

  return (
    <div className="relative">
      <textarea
        ref={area}
        id={id}
        value={text}
        rows={1}
        autoFocus={autoFocus}
        spellCheck={false}
        placeholder={t("effectEditor.field.placeholder")}
        aria-label={
          id === undefined ? t("effectEditor.field.ability") : undefined
        }
        aria-describedby={describedBy}
        aria-invalid={wrong || undefined}
        // A textarea keeps its textbox role: no aria-expanded on it (the ▾ button has it), a popup it may have.
        aria-haspopup="listbox"
        aria-autocomplete="list"
        aria-controls={listed ? listId : undefined}
        aria-activedescendant={chosen ? optionId(active) : undefined}
        className={cn(
          "block w-full resize-none overflow-hidden rounded-md border-2 bg-taupe-900 py-2 pr-10 pl-3 font-mono text-sm leading-6 text-white outline-none placeholder:text-taupe-400",
          wrong
            ? "border-red-400/70"
            : unfinished
              ? "border-amber-300/50"
              : "border-taupe-600 focus:border-taupe-300",
        )}
        onChange={(e) => {
          const el = e.currentTarget;
          if (inserting.current) {
            inserting.current = false;
            onChange(el.value);
            return;
          }
          const how = (e.nativeEvent as InputEvent).inputType;
          // Undone or redone: the numbers Tab was to go through are no longer there.
          if (how === "historyUndo" || how === "historyRedo") stops.current = null;
          setSelection([el.selectionStart, el.selectionEnd]);
          // Typing over an inserted number: Tab still goes to the next one.
          setOpen(!stops.current && atLineEnd(el.value, el.selectionEnd));
          onChange(el.value);
        }}
        onSelect={readSelection}
        onKeyDown={onKeyDown}
        onFocus={() => {
          setFocused(true);
          readSelection();
          if (pointer.current && text.trim() === "") setOpen(true);
          pointer.current = false;
        }}
        onBlur={() => {
          setFocused(false);
          setOpen(false);
          stops.current = null;
        }}
        onMouseDown={() => {
          pointer.current = true;
          setOpen(false);
          stops.current = null;
        }}
      />
      <button
        type="button"
        // Out of the Tab order, as in the ARIA combobox pattern: the keys open the list from the text.
        tabIndex={-1}
        aria-label={t("effectEditor.field.suggestions")}
        aria-expanded={shown}
        aria-controls={listed ? listId : undefined}
        title={t("effectEditor.field.suggestionsTitle")}
        // The focus stays in the text, with its caret.
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => (visible ? setOpen(false) : openHere())}
        className="absolute top-2 right-2 flex size-7 cursor-pointer items-center justify-center rounded text-taupe-300 hover:bg-taupe-700 hover:text-white">
        <span aria-hidden="true">▾</span>
      </button>
      {visible && place && (
        <div
          ref={menu}
          // A click in the list keeps the focus in the text.
          onMouseDown={(e) => e.preventDefault()}
          className="absolute z-10 max-h-80 scroll-pb-10 overflow-y-auto rounded-md border border-taupe-500 bg-taupe-700 text-sm shadow-2xl shadow-black/50"
          style={{ top: place.top, left: place.left, width: place.width }}>
          {suggestions.length === 0 ? (
            <p className="px-3 py-2 text-taupe-300">
              {t("effectEditor.field.nothing")}
            </p>
          ) : (
            <div
              id={listId}
              role="listbox"
              aria-label={t("effectEditor.field.suggestions")}>
              {suggestions.map((s, i) => (
                <div key={`${s.from}|${s.role}|${s.label}`}>
                  {i === firstMisfit && (
                    // Only seen: each of these options says why it doesn't fit once it is the active one.
                    <p
                      aria-hidden="true"
                      className="border-t border-taupe-500 px-3 pt-2 pb-1 text-xs text-taupe-300 uppercase">
                      {t("effectEditor.field.doesNotFit")}
                    </p>
                  )}
                  <div
                    id={optionId(i)}
                    data-index={i}
                    role="option"
                    aria-selected={i === active}
                    aria-describedby={
                      i === active && chosen && chosen.role !== "logic"
                        ? aboutId
                        : undefined
                    }
                    className={cn(
                      "cursor-pointer px-3 py-1.5",
                      i === active && "bg-taupe-600",
                    )}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      insert(s);
                    }}
                    onMouseMove={() => setActive(i)}>
                    <div className="flex items-baseline gap-2">
                      <span
                        className={cn(
                          "flex-1 font-mono break-words whitespace-pre-wrap",
                          s.issue && "text-taupe-300",
                        )}>
                        <Written
                          suggestion={s}
                          typed={
                            s.search
                              ? [0, 0]
                              : typedPart(s, text.slice(s.from, cursor))
                          }
                        />
                      </span>
                      <span className="shrink-0 text-xs text-taupe-300">
                        {s.role === "effect"
                          ? typeof s.detail === "string" && isCategory(s.detail)
                            ? t(`effectEditor.field.categories.${s.detail}`)
                            : translateError(s.detail)
                          : s.role === "logic"
                            ? translateError(s.detail)
                            : t(`effectEditor.field.roles.${s.role}`)}
                        {s.official > 0 && ` · ${s.official}×`}
                      </span>
                    </div>
                    {s.issue && i === active && (
                      <p className="mt-0.5 text-xs text-red-300">
                        {translateError(s.issue)}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
          {chosen && chosen.role !== "logic" && (
            <p
              id={aboutId}
              className="sticky bottom-0 border-t border-taupe-500 bg-taupe-800 px-3 py-1.5 text-xs text-taupe-200">
              {about(chosen)}
            </p>
          )}
        </div>
      )}
      <p role="status" className="sr-only">
        {said}
      </p>
    </div>
  );
};

/** Where what is typed is in the suggestion: after the space it puts after a period typed right before. */
const typedPart = (s: Suggestion, typed: string): [number, number] => {
  const lead = s.insert.startsWith(" ") && !typed.startsWith(" ") ? 1 : 0;
  return [lead, lead + typed.length];
};

/** A suggestion's text: what is already typed in bold, its numbers marked, line breaks shown. */
const Written = ({
  suggestion,
  typed: [from, to],
}: {
  suggestion: Suggestion;
  typed: [number, number];
}) => {
  const { t } = useLanguageContext();
  const isTyped = (k: number) => k >= from && k < to;
  const { insert, numbers } = suggestion;
  const parts: React.ReactNode[] = [];
  let i = 0;
  while (i < insert.length) {
    const number = numbers.find(([a]) => a === i);
    if (number) {
      parts.push(
        <span key={i} className="rounded-sm bg-amber-300/20 px-0.5 text-amber-200">
          {insert.slice(number[0], number[1])}
        </span>,
      );
      i = number[1];
      continue;
    }
    let j = i + 1;
    while (
      j < insert.length &&
      !numbers.some(([a]) => a === j) &&
      isTyped(j) === isTyped(i) &&
      insert[j] !== "\n" &&
      insert[i] !== "\n"
    )
      j++;
    const piece = insert.slice(i, j);
    parts.push(
      piece === "\n" ? (
        <span key={i} className="text-taupe-400">
          <span aria-hidden="true">↵</span>
          <span className="sr-only"> {t("effectEditor.field.newLine")} </span>
        </span>
      ) : (
        <span key={i} className={isTyped(i) ? "font-bold" : undefined}>
          {piece}
        </span>
      ),
    );
    i = j;
  }
  return <>{parts}</>;
};
