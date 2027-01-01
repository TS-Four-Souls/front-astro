import type { DetailedState, GameParametersJson, Room } from "@/shared/api";
import { HotkeyScope } from "@/utils/hotkey";
import { socket } from "@/utils/socket";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useHotkeys } from "react-hotkeys-hook";

interface GameContextProps {
  state: DetailedState;
  parameters: GameParametersJson;
  isSpectator: boolean;
  isHandUp: boolean;
  setIsHandUp: (isHandUp: boolean) => void;
  isCheatViewOpen: boolean;
  setIsCheatViewOpen: (isCheatViewOpen: boolean) => void;
  cheatRemovableCards: Set<number>;
  room: Room;
}

/** No card to remove (the cheat view closed): always this set, so that setting it again changes nothing. */
const NO_CARDS: Set<number> = new Set();

const GameContext = createContext<GameContextProps>({
  state: undefined as unknown as DetailedState,
  parameters: undefined as unknown as GameParametersJson,
  isSpectator: false,
  isHandUp: false,
  setIsHandUp: () => {},
  isCheatViewOpen: false,
  setIsCheatViewOpen: () => {},
  cheatRemovableCards: new Set(),
  room: undefined as unknown as Room,
});

interface GameProviderProps {
  children: React.ReactNode;
  state: DetailedState;
  parameters: GameParametersJson;
  isSpectator?: boolean;
  room: Room;
}

export const GameProvider = ({
  children,
  state,
  parameters,
  isSpectator = false,
  room,
}: GameProviderProps) => {
  const [isHandUp, setIsHandUp] = useState(false);
  const [isCheatViewOpen, setIsCheatViewOpen] = useState(false);
  const [cheatRemovableCards, setCheatRemovableCards] =
    useState<Set<number>>(NO_CARDS);
  useHotkeys("shift", (e) => setIsHandUp(e.type === "keydown"), {
    scopes: [HotkeyScope.Main],
    keydown: true,
    keyup: true,
  });

  useEffect(() => {
    if (isCheatViewOpen) {
      socket.emit("debugListCardsICanRemove", (response) => {
        if (response.status === 200) {
          setCheatRemovableCards(
            new Set(response.cards.map((card) => card.globalId)),
          );
        } else {
          setCheatRemovableCards(NO_CARDS);
        }
      });
    } else setCheatRemovableCards(NO_CARDS); // the same set: no second render for each new state
  }, [state, isCheatViewOpen]);

  const value = useMemo(
    () => ({
      state,
      parameters,
      isSpectator,
      isHandUp,
      setIsHandUp,
      isCheatViewOpen,
      setIsCheatViewOpen,
      cheatRemovableCards,
      room,
    }),
    [
      state,
      parameters,
      isSpectator,
      isHandUp,
      isCheatViewOpen,
      cheatRemovableCards,
      room,
    ],
  );

  return <GameContext.Provider value={value}>{children}</GameContext.Provider>;
};

export const useGameContext = () => {
  return useContext(GameContext);
};
