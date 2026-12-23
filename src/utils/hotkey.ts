export enum HotkeyScope {
  Main = "main",
  Popup = "popup",
  Selection = "selection",
  Emote = "emote",
}

/** Return true if the hotkey is a single letter */
export const shouldUseKey = (hotkey: string): boolean => {
  return hotkey.length === 1 && hotkey.match(/[a-z]/i) !== null;
};

/**
 * Keyboard handler for a button's hotkey: one key press is one click.
 * - Auto-repeat events (key held down) are ignored, so holding Space cannot
 *   submit a prompt and then resolve the stack once the popup closes.
 * - The focused button is blurred: browsers "click" a focused button on Space
 *   (on key up) or Enter, which would trigger a second, unrelated click.
 *   Use together with the `preventDefault: true` option of useHotkeys.
 */
export const buttonHotkeyHandler =
  (onClick: (() => void) | undefined) => (event: KeyboardEvent) => {
    if (event.repeat) return;
    if (document.activeElement instanceof HTMLButtonElement) {
      document.activeElement.blur();
    }
    onClick?.();
  };
