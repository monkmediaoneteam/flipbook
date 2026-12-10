/**
 * Air gestures from the sensor. It is expected to act as a USB keyboard:
 *   swipe left  -> Left Arrow   (go back a page)
 *   swipe right -> Right Arrow  (go forward a page)
 *   hand held over the sensor -> Escape (close the book)
 * A sensor that talks another way only needs to be translated into these actions here.
 */
export type GestureAction = "next" | "prev" | "close";

const KEYS: Record<string, GestureAction> = {
  ArrowLeft: "prev",
  PageUp: "prev",
  ArrowRight: "next",
  PageDown: "next",
  Escape: "close",
};

export const actionForKey = (key: string): GestureAction | null => KEYS[key] ?? null;

/**
 * Mouse stand-in until the sensor is fitted: drag left or right to pull a page, or press and hold
 * still like a hand over the sensor. Set NEXT_PUBLIC_MOUSE_CONTROL=0 to turn it off.
 */
export const SWIPE_PX = 60;
export const HOLD_MS = 900;
/** Movement still counted as holding still. */
export const HOLD_SLACK_PX = 12;

/**
 * The action for a finished drag; the page follows the hand, so dragging left pulls the next page
 * over. Null if too short or mostly vertical. (The arrow keys the sensor sends are unchanged.)
 */
export function actionForDrag(dx: number, dy: number): GestureAction | null {
  if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) <= Math.abs(dy)) return null;
  return dx < 0 ? "next" : "prev";
}

/** Time for one page turn plus a little margin. */
export const TURN_MS = 850;

/**
 * Sensors often report one wave several times. Returns how long to wait before acting, or null to
 * ignore the signal: extra swipes during a turn are dropped, but a close is never lost.
 */
export function createGestureGate(turnMs = TURN_MS) {
  let busyUntil = 0;
  return (action: GestureAction, now: number): number | null => {
    const wait = Math.max(0, busyUntil - now);
    if (wait > 0 && action !== "close") return null;
    busyUntil = now + wait + turnMs;
    return wait;
  };
}
