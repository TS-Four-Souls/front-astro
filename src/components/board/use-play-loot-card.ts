import type { SelectionItem } from "@/shared/api";
import { closedChoices } from "@/shared/api";
import { socket } from "@/utils/socket";
import { useLanguageContext } from "../contexts/language-context";
import { usePromptContext } from "./contexts/prompt-context";
import { useToastContext } from "./contexts/toast-context";

/**
 * Plays a loot card, either from the hand or from the top of the loot deck:
 * prompts for its targets until the server accepts the play.
 */
export const usePlayLootCard = () => {
  const { ts, t, translateError } = useLanguageContext();
  const { toast } = useToastContext();
  const { addPrompt, removePrompt } = usePromptContext();

  const playCard = (
    type: "hand" | "topLootCard",
    index: number,
    selections: SelectionItem[] = [],
  ) => {
    socket.emit(
      "activate",
      { index, effectIndex: "tap", targetChoices: selections, type },
      (response) => {
        switch (response.status) {
          case 200:
            if (response.response.complete) {
            } else if (response.response.options.length === 0) {
              toast(
                "error",
                t("gameStep.play.errorToast.title"),
                t("gameStep.noOptionsAvailable"),
              );
            } else {
              const promptId = `card-play-${type}-${index}-${selections.length}-${Date.now()}`;
              addPrompt({
                promptId,
                isUnique: false,
                prompt: ts(response.response.description),
                options: response.response.options,
                minCount: response.response.min,
                maxCount: response.response.max,
                onSubmit: (additionalSelections) => {
                  playCard(type, index, [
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
            toast(
              "error",
              t("gameStep.play.errorToast.title"),
              translateError(response.error),
            );
            break;
        }
      },
    );
  };

  return playCard;
};
