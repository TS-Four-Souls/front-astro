import { cn } from "@/utils/cn";
import { CardHoverPreview } from "./card-hover-preview";
import { useGameAnimation } from "./contexts/game-animation";
import { useGameContext } from "./contexts/game-context";
import { useToastContext } from "./contexts/toast-context";
import { Pile } from "./pile";
import { useLanguageContext } from "../contexts/language-context";
import { discardCardCheat } from "./cheats";
import { usePlayLootCard } from "./use-play-loot-card";

export const Hand = () => {
  const { state, isHandUp, setIsHandUp, isCheatViewOpen, cheatRemovableCards } =
    useGameContext();
  const { block } = useToastContext();
  const { registerMeHandCardEl } = useGameAnimation();
  const { t } = useLanguageContext();

  const playLootCard = usePlayLootCard();
  const playCard = (index: number) => {
    setIsHandUp(false);
    playLootCard("hand", index);
  };

  const targetableCards = state.me.hand
    .filter((_, index) => isHandUp && index < 10)
    .map((card) => card.slug);

  return (
    <div className="pointer-events-none flex place-content-center place-items-center">
      <div
        className={cn(
          "hand-pile pointer-events-auto grid auto-cols-fr grid-flow-col gap-2 transition-transform duration-500",
        )}
        onMouseEnter={() => setIsHandUp(true)}
        onMouseLeave={() => setIsHandUp(false)}>
        {state.me.hand.map((card, index) => {
          // A free play doesn't use a loot play, so useLoot (no loot play left...) doesn't apply to it:
          // the server already checked it can be played in canBePlayed.
          const capable =
            card.free !== undefined || state.me.capabilities.useLoot === true
              ? card.canBePlayed
              : state.me.capabilities.useLoot;
          return (
            <div
              key={card.globalId}
              ref={(el) => registerMeHandCardEl(card.globalId, el)}>
              <Pile
                cheats={
                  isCheatViewOpen
                    ? {
                        discard: cheatRemovableCards.has(card.globalId)
                          ? () => discardCardCheat(card)
                          : undefined,
                      }
                    : undefined
                }
                globalId={card.globalId}
                cards={[{ slug: card.slug }]}
                className={cn(
                  "transition-transform",
                  capable === true ? "cursor-pointer" : "cursor-not-allowed",
                )}
                topCardClassName={cn(
                  "shadow-lg/30",
                  // Free play granted by another card: it doesn't use a loot play.
                  card.free !== undefined &&
                    "outline-[0.3em] outline-green-300",
                )}
                enableRandomRotation={false}
                onHoverPopover={() => (
                  <CardHoverPreview
                    card={card}
                    effectTextNumbers={card.effectTextNumbers}
                    orientation={card.orientation}
                    tooltip={{
                      capable,
                      title: t("gameStep.play.blockedTooltip.title"),
                    }}
                  />
                )}
                onClickTopCardHotkey={
                  targetableCards.includes(card.slug)
                    ? `${(targetableCards.indexOf(card.slug) + 1) % 10},shift+${(targetableCards.indexOf(card.slug) + 1) % 10}`
                    : undefined
                }
                disabled={capable !== true}
                onClickTopCard={() =>
                  block(t("gameStep.play.blockedTooltip.title"), capable, () =>
                    playCard(index),
                  )
                }
                size={200}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
};
