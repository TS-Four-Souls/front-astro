import type { InPlayCard, Player } from "@/shared/api";
import { Pile } from "../pile";
import { useGameAnimation } from "../contexts/game-animation";
import { CardHoverPreview } from "../card-hover-preview";
import { useLanguageContext } from "@/components/contexts/language-context";
import { useToastContext } from "../contexts/toast-context";
import { useGameContext } from "../contexts/game-context";
import { socket } from "@/utils/socket";
import { useActivateInPlayCard } from "./use-activate-in-play-card";

interface OthersInPlaysProps {
  cards: InPlayCard[];
  player: Player;
}

export const OthersInPlays = ({ cards, player }: OthersInPlaysProps) => {
  const { registerInPlayCardEl } = useGameAnimation();
  const { t, translateError } = useLanguageContext();
  const { toast, block } = useToastContext();
  const { state } = useGameContext();
  const activateInPlayCard = useActivateInPlayCard();

  const onTargetableCardClick = (card: InPlayCard) => {
    socket.emit("attackMonster", { card }, (response) => {
      if (response.status === 400)
        toast(
          "error",
          t("gameStep.attack.errorToast.title"),
          translateError(response.error),
        );
    });
  };

  return cards.map((card, index) => {
    if (card === undefined) {
      return <div key={`empty-${index}`} className="h-full w-full" />;
    }
    const inPlayIndex = player.inPlay.indexOf(card);
    const activatable =
      inPlayIndex !== -1 &&
      card.effects !== undefined &&
      card.effects.length > 0;
    const activate = () =>
      block(t("capability.cannotActivate"), card.capabilities.activate, () =>
        activateInPlayCard(card, {
          type: "inPlay",
          index: inPlayIndex,
          ownerId: player.name,
        }),
      );
    const attackRequirement = state.me.attackRequirements.find(
      (requirement) =>
        requirement.target !== "topDeck" &&
        requirement.target.globalId === card.globalId,
    );
    return (
      <div
        key={card.globalId}
        ref={(el) => registerInPlayCardEl(card.globalId, el)}>
        <Pile
          globalId={card.globalId}
          cards={[
            {
              slug: card.slug,
              parent:
                typeof card === "object" &&
                "parent" in card &&
                typeof card.parent === "string"
                  ? card.parent
                  : undefined,
              charged: card.charged,
              eternal: card.eternal,
              engagedInCombat: card.stats?.isEngagedInCombat === true,
              engagedInPurchase:
                card === player.character && player.isEngagedInPurchase,
              effects: card.stats?.temporaryEffect,
              effectTextNumbers: card.effectTextNumbers,
              counters: card.counters,
              stats: card.stats,
              isRequiredAttack: attackRequirement !== undefined,
            },
          ]}
          disabled={
            activatable
              ? card.capabilities.activate !== true
              : card.stats
                ? card.stats.capabilities.targetable !== true
                : undefined
          }
          onHoverPopover={() => (
            <CardHoverPreview
              card={card}
              effectTextNumbers={card.effectTextNumbers}
              stats={card.stats}
              effects={card.stats?.temporaryEffect}
              counters={card.counters}
              isEternal={card.eternal}
              tooltip={
                activatable
                  ? {
                      title: t("gameStep.activate.blockedTooltip.title"),
                      capable: card.capabilities.activate,
                    }
                  : card.stats
                    ? [
                        {
                          capable: card.stats.capabilities.targetable,
                          title: t("gameStep.attack.blockedTooltip.title"),
                        },
                        {
                          enabled: attackRequirement !== undefined,
                          title: t("gameStep.attack.requiredTooltip.title"),
                          content:
                            attackRequirement &&
                            t("gameStep.attack.requiredTooltip.message", {
                              card: attackRequirement.source.nameKey,
                            }),
                        },
                      ]
                    : undefined
              }
            />
          )}
          onClickTopCard={
            activatable
              ? activate
              : card.stats
                ? () =>
                    block(
                      t("gameStep.attack.blockedTooltip.title"),
                      card.stats!.capabilities.targetable,
                      () => onTargetableCardClick(card),
                    )
                : undefined
          }
        />
      </div>
    );
  });
};
