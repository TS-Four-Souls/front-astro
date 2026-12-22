import type {
  SelectionItem,
  SerializedTranslation,
  StackElement,
  DeckName,
} from "@/shared/api";
import { cn } from "@/utils/cn";
import { Dice } from "@/icons/dice";
import { Card } from "./card";
import { usePopoverContext } from "./contexts/popover-context";
import { useRevealGesture } from "./use-reveal-gesture";
import { useLanguageContext } from "../contexts/language-context";
import { replaceTokens } from "@/utils/replaceToken";

interface StackElementIconProps {
  element: StackElement;
}

export const StackElementIcon = ({ element }: StackElementIconProps) => {
  const { setPopover, closePopover } = usePopoverContext();
  const revealProps = useRevealGesture((target) => {
    setPopover({
      anchor: target.getBoundingClientRect(),
      anchorElement: target,
      content: (
        <div className="flex flex-col items-center gap-3">
          <PopoverIcon element={element} />
          <PopoverContent element={element} />
        </div>
      ),
    });
  }, closePopover);

  return (
    <div
      {...revealProps}
      className="flex shrink-0 items-center justify-center transition-transform ease-out-back hover:scale-110">
      <Icon element={element} />
    </div>
  );
};

interface PopoverContentProps {
  element: StackElement;
}

const PopoverIcon = ({ element }: StackElementIconProps) => {
  switch (element.type) {
    case "diceRoll":
      return (
        <Dice
          value={element.diceRoll}
          className="size-24 shrink-0 rounded-[20%]"
        />
      );
    case "diceWillRoll":
    case "LootCardEffect":
    case "effect":
      return (
        <Card
          card={element.card}
          effectTextNumbers={element.card.effectTextNumbers}
          orientation={element.card.orientation}
          visualEffectBox={element.visualEffectBox}
          size={22}
        />
      );
    case "lootStep":
      return (
        <img
          src="/stack-icons/loot-step.png"
          className="size-24 shrink-0 rounded-[20%]"
        />
      );
    case "endOfTurn":
      return (
        <img
          src="/stack-icons/end-of-turn.png"
          className="size-24 shrink-0 rounded-[20%]"
        />
      );
    case "damage":
      return (
        <img
          src={getDamageIcon(element.damage)}
          alt="damage"
          className="size-24 shrink-0 rounded-[20%]"
        />
      );
    case "death":
      return (
        <img
          src="/stack-icons/death.png"
          alt="death"
          className="size-24 shrink-0 rounded-[20%]"
        />
      );
  }
};

const PopoverContent = ({ element }: PopoverContentProps) => {
  const { ts, t } = useLanguageContext();
  switch (element.type) {
    case "diceRoll": {
      const result = `${element.diceRoll} ${element.modifier !== 0 ? `(+${element.modifier})` : ""}`;
      const serialized: SerializedTranslation = {
        key: "gameStep.stack.stackElement.cardRoll",
        interpolates: {
          player: `{{1}}`,
          result: `{{2}}`,
        },
      };
      const msg = replaceTokens(ts(serialized), [
        [
          `{{1}}`,
          <span
            key="player"
            className="font-bold"
            style={{ color: element.issuer.color }}>
            {ts(element.issuer.nameKey)}
          </span>,
        ],
        [`{{2}}`, <span className="font-bold text-white">{result}</span>],
      ]);

      return (
        <div className="max-w-64 px-2 text-center leading-tight text-taupe-400">
          {msg}
        </div>
      );
    }

    case "diceWillRoll": {
      const serialized: SerializedTranslation = {
        key: element.attackRoll
          ? "gameStep.stack.stackElement.diceWillRollForAttack"
          : "gameStep.stack.stackElement.diceWillRollForCard",
        interpolates: {
          player: `{{1}}`,
          card: `{{2}}`,
        },
      };
      const msg = replaceTokens(ts(serialized), [
        [
          `{{1}}`,
          <span
            key="player"
            className="font-bold"
            style={{ color: element.issuer.color }}>
            {ts(element.issuer.nameKey)}
          </span>,
        ],
        [
          `{{2}}`,
          <span key="card" className="font-bold text-white">
            {ts(element.card!.nameKey)}
          </span>,
        ],
      ]);
      return (
        <div className="max-w-64 px-2 text-center leading-tight text-taupe-400">
          {msg}
        </div>
      );
    }

    case "LootCardEffect": {
      const serialized: SerializedTranslation = {
        key: "gameStep.stack.stackElement.lootCardEffect",
        interpolates: {
          player: `{{1}}`,
          card: `{{2}}`,
        },
      };
      const msg = replaceTokens(ts(serialized), [
        [
          `{{1}}`,
          <span
            key="player"
            className="font-bold"
            style={{ color: element.issuer.color }}>
            {ts(element.issuer.nameKey)}
          </span>,
        ],
        [
          `{{2}}`,
          <span key="player" className="font-bold text-white">
            {ts(element.card.nameKey)}
          </span>,
        ],
      ]);
      return (
        <div className="max-w-64 px-2 text-center leading-tight text-taupe-400">
          {msg}
          <div className="mt-1 flex flex-col items-center gap-1">
            <SelectionsList selections={element.targets} />
          </div>
        </div>
      );
    }

    case "effect": {
      return (
        <div className="max-w-64 px-2 text-center leading-tight text-taupe-400">
          <span style={{ color: element.issuer.color }} className="font-bold">
            {ts(element.issuer.nameKey)}
          </span>
          <div className="mt-1 flex flex-col items-center gap-1">
            <SelectionsList selections={element.targets} />
          </div>
        </div>
      );
    }

    case "lootStep": {
      const serialized: SerializedTranslation = {
        key: "gameStep.stack.stackElement.loots",
        interpolates: {
          player: `{{1}}`,
          value: `{{2}}`,
        },
      };
      const msg = replaceTokens(ts(serialized), [
        [
          `{{1}}`,
          <span className="font-bold" style={{ color: element.player.color }}>
            {ts(element.player.nameKey)}
          </span>,
        ],
        [
          `{{2}}`,
          <span className="font-bold text-white">
            {element.nbLoots.toString()}
          </span>,
        ],
      ]);
      return (
        <div className="max-w-64 px-2 text-center leading-tight text-taupe-400">
          {msg}
        </div>
      );
    }

    case "endOfTurn": {
      const serialized: SerializedTranslation = {
        key: "gameStep.stack.stackElement.turnEnded",
        interpolates: {
          player: `{{1}}`,
        },
      };
      const msg = replaceTokens(ts(serialized), [
        [
          `{{1}}`,
          <span className="font-bold" style={{ color: element.player.color }}>
            {ts(element.player.nameKey)}
          </span>,
        ],
      ]);
      return (
        <div className="flex flex-col items-center gap-3">
          <div className="max-w-64 px-2 text-center leading-tight text-taupe-400">
            {msg}
          </div>
        </div>
      );
    }

    case "damage": {
      const serialized: SerializedTranslation = {
        key: "gameStep.stack.stackElement.damageUsing",
        interpolates: {
          entity1: `{{1}}`,
          value: `{{2}}`,
          entity2: `{{3}}`,
          cardOrAttackRoll: `{{4}}`,
        },
      };
      const msg = replaceTokens(ts(serialized), [
        [
          `{{1}}`,
          <span className="font-bold" style={{ color: element.from.color }}>
            {ts(element.from.nameKey)}
            <br />
          </span>,
        ],
        [
          `{{2}}`,
          <span className="font-bold text-white">
            {element.damage.toString()}
          </span>,
        ],
        [
          `{{3}}`,
          <span className="font-bold" style={{ color: element.receiver.color }}>
            {ts(element.receiver.nameKey)}
            <br />
          </span>,
        ],
        [
          `{{4}}`,
          <span className="font-bold text-white">
            {"slug" in element.source
              ? ts(element.source.nameKey)
              : t("gameStep.stack.stackElement.anAttackRoll")}
          </span>,
        ],
      ]);
      return (
        <div className="max-w-64 px-2 text-center leading-tight text-taupe-400">
          {msg}
        </div>
      );
    }

    case "death": {
      const serialized: SerializedTranslation = {
        key: "gameStep.stack.stackElement.aKilledBusing",
        interpolates: {
          entity1: `{{1}}`,
          entity2: `{{2}}`,
          cardOrAttackRoll: `{{3}}`,
        },
      };
      const msg = replaceTokens(ts(serialized), [
        [
          `{{1}}`,
          <span className="font-bold" style={{ color: element.from.color }}>
            {ts(element.from.nameKey)}
          </span>,
        ],
        [
          `{{2}}`,
          <span className="font-bold" style={{ color: element.receiver.color }}>
            {ts(element.receiver.nameKey)}
          </span>,
        ],
        [
          `{{3}}`,
          <span className="font-bold text-white">
            {"slug" in element.source
              ? ts(element.source.nameKey)
              : t("gameStep.stack.stackElement.anAttackRoll")}
          </span>,
        ],
      ]);
      return (
        <div className="flex flex-col items-center gap-3">
          {"slug" in element.source && (
            <Card
              card={element.source}
              effectTextNumbers={element.source.effectTextNumbers}
              orientation={element.source.orientation}
              visualEffectBox={element.visualEffectBox}
              size={22}
            />
          )}
          <div className="max-w-64 px-2 text-center leading-tight text-taupe-400">
            {msg}
          </div>
        </div>
      );
    }
  }
};

interface IconProps {
  element: StackElement;
}

const Icon = ({ element }: IconProps) => {
  const borderColor = getBorderColor(element);

  switch (element.type) {
    case "diceRoll":
      return (
        <Dice
          value={element.diceRoll}
          className="size-10 rounded-[20%] border-[0.15em] bg-taupe-700 p-0.5 text-red-500"
          style={{ borderColor }}
        />
      );
    case "diceWillRoll":
      return (
        <Dice
          value={undefined}
          className="size-10 rounded-[20%] border-[0.15em] bg-taupe-700 p-0.5 text-red-500"
          style={{ borderColor }}
        />
      );

    case "LootCardEffect":
    case "effect": {
      return (
        <Card
          containerClassName="size-10 rounded-[20%] border-[0.15em] bg-taupe-700"
          containerStyle={{ borderColor }}
          orientation={element.card.orientation}
          card={element.card}
          effectTextNumbers={element.card.effectTextNumbers}
          icon
        />
      );
    }

    case "lootStep": {
      return (
        <div
          className={cn(
            "relative aspect-square size-10 overflow-hidden rounded-[20%] border-[0.15em] bg-taupe-700",
          )}
          style={{ borderColor }}>
          <img
            src="/stack-icons/loot-step.png"
            className="absolute origin-bottom scale-155"
          />
        </div>
      );
    }

    case "endOfTurn": {
      return (
        <div
          className={cn(
            "aspect-square size-10 overflow-hidden rounded-[20%] border-[0.15em] bg-taupe-700",
          )}
          style={{ borderColor }}>
          <img src="/stack-icons/end-of-turn.png" />
        </div>
      );
    }

    case "damage":
      return (
        <img
          src={getDamageIcon(element.damage)}
          alt="damage"
          className={cn(
            "size-10 shrink-0 rounded-[20%] border-[0.15em] bg-taupe-700 p-0.5",
          )}
          style={{ borderColor }}
          draggable={false}
        />
      );

    case "death":
      return (
        <img
          src="/stack-icons/death.png"
          alt="death"
          className={cn(
            "size-10 shrink-0 rounded-[20%] border-[0.15em] bg-taupe-700 p-0.5",
          )}
          style={{ borderColor }}
          draggable={false}
        />
      );
  }
};

const getBorderColor = (element: StackElement) => {
  switch (element.type) {
    case "diceRoll":
    case "LootCardEffect":
    case "diceWillRoll":
    case "effect":
      return element.issuer.color;
    case "damage":
    case "death":
      return element.from.color;
    case "lootStep":
    case "endOfTurn":
      return element.player.color;
    default:
      return "border-taupe-700";
  }
};

export const SelectionsList = ({
  selections,
}: {
  selections: SelectionItem[];
}): React.ReactNode => {
  const { t } = useLanguageContext();
  return (
    selections.length > 0 && (
      <>
        <span>{t("gameStep.stack.stackElement.chose")}</span>
        {selections.length === 1 ? (
          <span className="font-bold text-taupe-300">
            <SelectionContent selection={selections[0]} />
          </span>
        ) : (
          <ol className="flex list-decimal flex-col gap-2 pr-4 pl-6 text-left font-bold text-taupe-300 marker:font-normal marker:text-taupe-400">
            {selections.map((target, index) => (
              <li key={index} className="pl-2">
                <SelectionContent selection={target} />
              </li>
            ))}
          </ol>
        )}
      </>
    )
  );
};

export const SelectionContent = ({
  selection,
}: {
  selection: SelectionItem;
}): React.ReactNode => {
  const { ts, t } = useLanguageContext();
  switch (selection.type) {
    case "card":
      return ts(selection.payload.nameKey);
    case "stackElement":
      switch (selection.payload.type) {
        case "death":
          return t("gameStep.stack.stackElement.aKilledB", {
            entity1: selection.payload.from.nameKey,
            entity2: selection.payload.receiver.nameKey,
          });
        case "diceRoll":
          return selection.payload.card
            ? ts(selection.payload.card.nameKey)
            : t("gameStep.stack.stackElement.anAttackRoll") +
                " - " +
                t("gameStep.stack.stackElement.cardRoll", {
                  player: selection.payload.issuer.nameKey,
                  result: selection.payload.diceRoll,
                });
        case "damage":
          return t("gameStep.stack.stackElement.damage", {
            entity1: selection.payload.from.nameKey,
            value: selection.payload.damage,
            entity2: selection.payload.receiver.nameKey,
          });
        case "effect":
          return `${ts(selection.payload.issuer.nameKey)} - ${ts(selection.payload.card.nameKey)}`;
        case "LootCardEffect":
          return t("gameStep.stack.stackElement.lootCardEffect", {
            player: selection.payload.issuer.nameKey,
            card: selection.payload.card.nameKey,
          });
        case "lootStep":
          return t("gameStep.stack.stackElement.lootStep", {
            player: selection.payload.player.nameKey,
            value: selection.payload.nbLoots,
          });
        case "endOfTurn":
          return t("gameStep.stack.stackElement.endOfTurn", {
            player: selection.payload.player.nameKey,
          });
        case "diceWillRoll":
          return t("gameStep.stack.stackElement.diceWillRoll", {
            player: selection.payload.issuer.nameKey,
          });
      }
    case "deck":
      return t(`startStep.gameParams.decks.${selection.payload as DeckName}`);
    case "player":
      return (
        <span style={{ color: selection.payload.color }}>
          {ts(selection.payload.nameKey)}
        </span>
      );
    case "monster":
      return (
        <span style={{ color: selection.payload.color }}>
          {ts(selection.payload.nameKey)}
        </span>
      );
    case "string":
      return selection.payload;
    case "number":
      return selection.payload;
    case "boolean":
      return selection.payload;
    case "couplePlayerHand":
      return t("gameStep.stack.stackElement.hand", {
        player: selection.payload.player.nameKey,
      });
    case "object":
    case "character":
    case "array":
    case "null":
    case "unknown":
      return "Unknown";
  }
};

const getDamageIcon = (damage: number) => {
  switch (damage) {
    case 1:
      return "/stack-icons/damage-1.png";
    case 2:
      return "/stack-icons/damage-2.png";
    case 3:
      return "/stack-icons/damage-3.png";
    default:
      return "/stack-icons/damage-4.png";
  }
};
