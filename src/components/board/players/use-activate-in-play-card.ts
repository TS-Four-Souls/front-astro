import type { InPlayCard, SelectionItem } from "@/shared/api";
import { closedChoices } from "@/shared/api";
import { socket } from "@/utils/socket";
import { useLanguageContext } from "@/components/contexts/language-context";
import { usePromptContext } from "../contexts/prompt-context";
import { useToastContext } from "../contexts/toast-context";

export interface InPlayCardLocation {
  type: "character" | "inPlay";
  /** Index in the in-play area of the owner. */
  index: number;
  /** Owner of the card when activating another player's item (e.g. Possession). */
  ownerId?: string;
}

/**
 * Activates an in-play card: prompts for the effect to use when the card has several,
 * then for the targets of that effect, until the server accepts the activation.
 */
export const useActivateInPlayCard = () => {
  const { ts, t, translateError } = useLanguageContext();
  const { toast } = useToastContext();
  const { addPrompt, removePrompt } = usePromptContext();

  return (card: InPlayCard, location: InPlayCardLocation) => {
    const promptKey = `${card.slug}-${location.ownerId ?? "me"}-${location.index}`;
    const activateCard = (
      effectIndex: number,
      selections: SelectionItem[] = [],
    ) => {
      socket.emit(
        "activateWithID",
        {
          index: location.index,
          effectIndex,
          targetChoices: selections,
          type: location.type,
          ownerId: location.ownerId,
        },
        (response) => {
          switch (response.status) {
            case 200:
              if (response.response.complete) {
              } else if (response.response.options.length === 0) {
                toast(
                  "error",
                  t("gameStep.activate.errorToast.title"),
                  t("gameStep.noOptionsAvailable"),
                );
              } else {
                const promptId = `card-activation-${promptKey}-${effectIndex}-${selections.length}-${Date.now()}`;
                addPrompt({
                  promptId,
                  isUnique: false,
                  prompt: ts(response.response.description),
                  options: response.response.options,
                  minCount: response.response.min,
                  maxCount: response.response.max,
                  onSubmit: (additionalSelections) => {
                    activateCard(effectIndex, [
                      ...selections,
                      // Fewer than the maximum closes this selector.
                      ...closedChoices(
                        additionalSelections,
                        response.response.max,
                      ),
                    ]);
                    removePrompt(promptId);
                  },
                  onCancel: () => {
                    removePrompt(promptId);
                  },
                });
              }
              break;
            case 400:
            default:
              toast(
                "error",
                t("gameStep.activate.errorToast.title"),
                translateError(response.error),
              );
              break;
          }
        },
      );
    };

    // First, check if the card has multiple effects
    // If it does, we need to first prompt the user to select an effect
    if (card.effects && card.effects.length > 1) {
      type CardEffectSelectionItem = Extract<
        SelectionItem,
        { type: "cardEffect" }
      >;
      const effects: CardEffectSelectionItem[] = card.effects.map((effect) => ({
        type: "cardEffect",
        payload: {
          card: card,
          visualEffectBox: effect.visualEffectBox,
          index: effect.index,
          description: effect.description,
        },
      }));

      const promptId = `select-card-effect-${promptKey}-${Date.now()}`;
      addPrompt<CardEffectSelectionItem>({
        promptId,
        isUnique: false,
        prompt: t("gameStep.activate.popup.title"),
        options: effects,
        minCount: 1,
        maxCount: 1,
        onSubmit: (selectedEffect) => {
          activateCard(selectedEffect[0].payload.visualEffectBox.startIndex);
          removePrompt(promptId);
        },
        onCancel: () => {
          removePrompt(promptId);
        },
      });
    } else if (card.effects && card.effects.length === 1) {
      activateCard(card.effects[0].visualEffectBox.startIndex);
    }
  };
};
