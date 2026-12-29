/** What lays out a textarea's text: copied onto a hidden block to find where a position of the text is drawn. */
const LAYOUT = [
  "boxSizing",
  "width",
  "borderTopWidth",
  "borderRightWidth",
  "borderBottomWidth",
  "borderLeftWidth",
  "paddingTop",
  "paddingRight",
  "paddingBottom",
  "paddingLeft",
  "fontStyle",
  "fontVariant",
  "fontWeight",
  "fontStretch",
  "fontSize",
  "lineHeight",
  "fontFamily",
  "textAlign",
  "textTransform",
  "textIndent",
  "letterSpacing",
  "wordSpacing",
  "tabSize",
] as const;

/** Where a position of the textarea's text is drawn, from the textarea's top left corner (its scroll taken off). */
export function caretPosition(
  area: HTMLTextAreaElement,
  position: number,
): { top: number; left: number; height: number } {
  const style = getComputedStyle(area);
  const copy = document.createElement("div");
  for (const property of LAYOUT) copy.style[property] = style[property];
  Object.assign(copy.style, {
    // The widths of a border count only with a style.
    borderStyle: "solid",
    borderColor: "transparent",
    position: "absolute",
    visibility: "hidden",
    top: "0",
    left: "-9999px",
    whiteSpace: "pre-wrap",
    overflowWrap: "break-word",
    overflow: "hidden",
  });
  copy.textContent = area.value.slice(0, position);
  const mark = document.createElement("span");
  // Something to measure, also at the end of the text.
  mark.textContent = area.value.slice(position) || "\u200b";
  copy.appendChild(mark);
  document.body.appendChild(copy);
  const height =
    parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.25;
  const top =
    mark.offsetTop + parseFloat(style.borderTopWidth) - area.scrollTop;
  const left =
    mark.offsetLeft + parseFloat(style.borderLeftWidth) - area.scrollLeft;
  copy.remove();
  return { top, left, height };
}
