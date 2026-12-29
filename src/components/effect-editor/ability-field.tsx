import type { CardKind } from "@/shared/effectCatalogue";
import { suggest, type Suggestion } from "@/shared/effectEditor";
import { cn } from "@/utils/cn";
import {
  useEffect,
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

const ROLE: Record<Suggestion["role"], string> = {
  effect: "effect",
  static: "lasting",
  trigger: "trigger",
  cost: "cost",
  logic: "logic",
};

/** At the end of the text or of a line: where suggestions open as one types. */
const atLineEnd = (text: string, position: number) =>
  /^[ \t]*(\n|$)/.test(text.slice(position));

interface AbilityFieldProps {
  text: string;
  /** The kind of card the ability is read as. */
  kind: CardKind;
  onChange: (text: string) => void;
  /** Where the text stops being one of the catalogue's, to underline from there. */
  invalidFrom?: number;
  autoFocus?: boolean;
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
}: AbilityFieldProps) => {
  const area = useRef<HTMLTextAreaElement>(null);
  const menu = useRef<HTMLDivElement>(null);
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
  const select = useRef<[number, number] | null>(null);
  const stops = useRef<Stops | null>(null);
  // Focus from a click: the start of an empty ability is shown then, not when Tab goes through.
  const pointer = useRef(false);

  const cursor = selection[1];
  const visible = open && focused && selection[0] === selection[1];
  const suggestions = useMemo(
    () => (visible ? suggest(text, cursor, kind).slice(0, SHOWN) : []),
    [visible, text, cursor, kind],
  );
  const firstMisfit = suggestions.findIndex((s) => s.issue !== undefined);

  // The selection to put back once the new text is in the textarea.
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
    if (select.current) {
      el.setSelectionRange(...select.current);
      setSelection(select.current);
      select.current = null;
    }
  }, [text]);

  useLayoutEffect(() => {
    const el = area.current;
    if (!visible || !el) return setPlace(null);
    const at = caretPosition(el, cursor);
    const width = el.parentElement?.clientWidth ?? el.clientWidth;
    const menuWidth = Math.min(MENU_WIDTH, width);
    setPlace({
      top: el.offsetTop + at.top + at.height + 4,
      left: Math.max(0, Math.min(el.offsetLeft + at.left, width - menuWidth)),
      width: menuWidth,
    });
  }, [visible, cursor, text]);

  useEffect(() => setActive(0), [suggestions]);

  useEffect(() => {
    menu.current
      ?.querySelector(`[data-index="${active}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const readSelection = () => {
    const el = area.current;
    if (el) setSelection([el.selectionStart, el.selectionEnd]);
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
    if (next === text) {
      // The same text: no new render puts the selection back.
      area.current?.setSelectionRange(...select.current);
      setSelection(select.current);
      select.current = null;
    }
    onChange(next);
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
    if (["ArrowLeft", "ArrowRight", "Home", "End", "PageUp", "PageDown"].includes(e.key)) {
      // The caret moves away: what was suggested was for where it was.
      setOpen(false);
      stops.current = null;
      return;
    }
    if (e.key === " " && e.ctrlKey) {
      e.preventDefault();
      setOpen(true);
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

  const chosen = visible ? suggestions[active] : undefined;

  return (
    <div className="relative">
      <textarea
        ref={area}
        value={text}
        rows={1}
        autoFocus={autoFocus}
        spellCheck={false}
        placeholder="Type an ability, or press Ctrl+Space"
        aria-label="Ability"
        aria-expanded={visible}
        aria-autocomplete="list"
        className={cn(
          "block w-full resize-none overflow-hidden rounded-md border-2 bg-taupe-900 px-3 py-2 font-mono text-sm leading-6 text-white outline-none placeholder:text-taupe-400",
          // Red where the text stops being the catalogue's, amber while it is only unfinished.
          invalidFrom !== undefined && text.slice(invalidFrom).trim() !== ""
            ? "border-red-400/70"
            : invalidFrom !== undefined && text.trim() !== ""
              ? "border-amber-300/50"
              : "border-taupe-600 focus:border-taupe-300",
        )}
        onChange={(e) => {
          const el = e.currentTarget;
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
      {visible && place && (
        <div
          ref={menu}
          role="listbox"
          // A click in the list keeps the focus in the text.
          onMouseDown={(e) => e.preventDefault()}
          className="absolute z-10 max-h-80 scroll-pb-10 overflow-y-auto rounded-md border border-taupe-500 bg-taupe-700 text-sm shadow-2xl shadow-black/50"
          style={{ top: place.top, left: place.left, width: place.width }}>
          {suggestions.length === 0 ? (
            <p className="px-3 py-2 text-taupe-300">
              Nothing in the catalogue goes on from here.
            </p>
          ) : (
            suggestions.map((s, i) => (
              <div key={`${s.from}|${s.role}|${s.label}`}>
                {i === firstMisfit && (
                  <p className="border-t border-taupe-500 px-3 pt-2 pb-1 text-xs text-taupe-300 uppercase">
                    Doesn't fit here
                  </p>
                )}
                <div
                  data-index={i}
                  role="option"
                  aria-selected={i === active}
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
                      {s.role === "effect" || s.role === "logic"
                        ? s.detail
                        : ROLE[s.role]}
                      {s.official > 0 && ` · ${s.official}×`}
                    </span>
                  </div>
                  {s.issue && i === active && (
                    <p className="mt-0.5 text-xs text-red-300">{s.issue}</p>
                  )}
                </div>
              </div>
            ))
          )}
          {chosen && chosen.role !== "logic" && (
            <p className="sticky bottom-0 border-t border-taupe-500 bg-taupe-800 px-3 py-1.5 text-xs text-taupe-200">
              {chosen.slots && chosen.slots.length > 0
                ? `Numbers: ${chosen.slots.map(([min, max, what]) => (min === max ? `${min} ${what}` : `${min} to ${max} ${what}`)).join(", ")}. `
                : ""}
              {chosen.official > 0
                ? `In ${chosen.official} official abilit${chosen.official === 1 ? "y" : "ies"}.`
                : "No official card has it."}
            </p>
          )}
        </div>
      )}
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
          ↵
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
