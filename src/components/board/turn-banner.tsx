import { useEffect, useRef, useState, type CSSProperties } from "react";
import { cn } from "@/utils/cn";
import { useGameContext } from "./contexts/game-context";
import { useLanguageContext } from "../contexts/language-context";

const DURATION_MINE_MS = 2200;
const DURATION_OTHER_MS = 1600;

interface Banner {
  key: number;
  playerName: string;
  color: string | undefined;
  mine: boolean;
}

/**
 * Big center-screen announcement shown whenever the active turn changes.
 * Screen-space (not affected by board zoom) and never blocks input.
 */
export const TurnBanner = () => {
  const { state, isSpectator } = useGameContext();
  const { t } = useLanguageContext();
  const [banner, setBanner] = useState<Banner | null>(null);
  const counter = useRef(0);

  useEffect(() => {
    if (!state.turn) return;
    const player = [state.me, ...state.players].find(
      (p) => p.name === state.turn,
    );
    const mine = !isSpectator && state.me.name === state.turn;
    counter.current += 1;
    setBanner({
      key: counter.current,
      playerName: state.turn,
      color: player?.color,
      mine,
    });
    const timeout = setTimeout(
      () => setBanner(null),
      mine ? DURATION_MINE_MS : DURATION_OTHER_MS,
    );
    return () => clearTimeout(timeout);
    // Only re-trigger when the turn actually changes hands.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.turn]);

  if (!banner) return null;

  const duration = banner.mine ? DURATION_MINE_MS : DURATION_OTHER_MS;

  return (
    <div
      key={banner.key}
      aria-live="polite"
      className="pointer-events-none absolute inset-0 z-[60] grid place-items-center"
      style={{ "--turn-banner-duration": `${duration}ms` } as CSSProperties}>
      <div
        className="turn-banner-band col-start-1 row-start-1 h-64 w-full"
        style={{
          background: `linear-gradient(90deg, transparent, color-mix(in srgb, ${banner.color ?? "black"} 35%, rgb(0 0 0 / 0.85)) 25%, color-mix(in srgb, ${banner.color ?? "black"} 35%, rgb(0 0 0 / 0.85)) 75%, transparent)`,
        }}
      />
      <div
        className={cn(
          "turn-banner-content col-start-1 row-start-1 flex items-center",
          banner.mine ? "gap-8" : "gap-5",
        )}>
        <img
          src="/stack-icons/loot-step.png"
          alt=""
          className={cn(
            "shrink-0 rounded-[20%] shadow-2xl",
            banner.mine ? "size-44" : "size-28",
          )}
        />
        <p
          className={cn(
            "text-stroke font-alt-stats font-bold whitespace-nowrap uppercase drop-shadow-lg",
            banner.mine ? "text-8xl" : "text-6xl",
          )}
          style={{ color: banner.color ?? "white" }}>
          {banner.mine
            ? t("gameStep.turnBanner.mine")
            : t("gameStep.turnBanner.other", {
                playerName: banner.playerName,
              })}
        </p>
      </div>
    </div>
  );
};
