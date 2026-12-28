import {
  type GameOverBroadcast,
  type Room,
  type RoomBroadcast,
} from "@/shared/api";
import { socket } from "@/utils/socket";
import { storage } from "@/utils/storage";
import { syncCustomSets } from "@/utils/customCards";
import { useEffect, useRef, useState } from "react";
import { Board } from "../board/board";
import { BoardScaleProvider } from "../board/contexts/board-scale-context";
import { BoardSelectionProvider } from "../board/contexts/board-selection-context";
import { GameAnimationProvider } from "../board/contexts/game-animation";
import { GameProvider } from "../board/contexts/game-context";
import { MainMenuProvider } from "../board/contexts/main-menu-context";
import { useToastContext } from "../board/contexts/toast-context";
import { OnboardingLayout } from "../onboarding-layout";
import { About } from "../onboarding/about";
import { CreateRoomForm } from "../onboarding/create-room-form";
import { Loading } from "../onboarding/loading";
import { RoomJoinForm } from "../onboarding/room-join-form";
import { RoomOptions } from "../onboarding/room-options";
import { SpectatorJoinPopup } from "../onboarding/spectator-join-popup";
import { SpectatorChrome } from "../spectator-chrome";
import { StartStep } from "../onboarding/start-step";
import { useLanguageContext } from "../contexts/language-context";
import { usePromptContext } from "../board/contexts/prompt-context";
import { GameOverPopup } from "../game-over-popup";

export const GamePage = () => {
  const { t, ts, translateError } = useLanguageContext();
  const [room, setRoom] = useState<Room | null>(null);
  const [gameOverBroadcast, setGameOverBroadcast] =
    useState<GameOverBroadcast | null>(null);

  const { toast, dismissAll } = useToastContext();
  const { clearPrompts } = usePromptContext();
  const [tryingToRejoin, setTryingToRejoin] = useState<boolean>(true);
  const [showSpectatorJoinPopup, setShowSpectatorJoinPopup] =
    useState<boolean>(false);
  const [spectatorPopupIntent, setSpectatorPopupIntent] = useState<
    "entry" | "join"
  >("entry");

  // The socket listeners are registered once; read the translation and toast functions
  // through a ref so they follow language changes instead of keeping the first render's.
  const latest = useRef({
    t,
    ts,
    translateError,
    toast,
    dismissAll,
    clearPrompts,
  });
  latest.current = { t, ts, translateError, toast, dismissAll, clearPrompts };

  useEffect(() => {
    // The room we were in is gone (pruned while we were disconnected, server restarted…):
    // leave it instead of showing a board that no longer accepts actions.
    function onRejoinFailed(error: Parameters<typeof translateError>[0]) {
      const message = latest.current.translateError(error);
      console.log("[🔌 Socket] Failed to rejoin", message);
      storage.removeItem("roomId");
      storage.removeItem("userId");
      setRoom(null);
      setShowSpectatorJoinPopup(false);
      latest.current.toast("error", message, "");
    }

    function onConnect() {
      console.log("[🔌 Socket] Connected to socket");

      const roomId = storage.getItem("roomId");
      const userId = storage.getItem("userId");

      if (userId && roomId) {
        socket.emit(
          "enterRoom",
          { type: "rejoin", roomId, userId },
          (response) => {
            if (response.status === 400) onRejoinFailed(response.error);
          },
        );
      } else if (roomId) {
        socket.emit("enterRoom", { type: "spectate", roomId }, (response) => {
          if (response.status === 400) onRejoinFailed(response.error);
        });
      }
      setTryingToRejoin(false);
    }

    function onConnectError(error: any) {
      console.error("[🔌 Socket] Failed to connect to socket", error);
    }

    function onDisconnect() {
      console.log("[🔌 Socket] Disconnected from socket");
    }

    function onRoomGameOver() {
      console.log("[🔌 Socket] Room game over");
    }

    function onRoomChanged(room: Room | null) {
      console.log("[🔌 Socket] Room changed", room);
      syncCustomSets(room);
      setRoom(room);
      if (room?.id) {
        storage.setItem("roomId", room.id);
      } else {
        storage.removeItem("roomId");
        setShowSpectatorJoinPopup(false);
      }
    }

    function onGameOver(gameOverBroadcast: GameOverBroadcast) {
      console.log("[🔌 Socket] Game over", gameOverBroadcast);
      setGameOverBroadcast(gameOverBroadcast);
    }

    function onGameQuit(userId: string) {
      const { t, toast, dismissAll, clearPrompts } = latest.current;
      clearPrompts();
      dismissAll();
      toast(
        "info",
        t("toast.exit.title", {
          player: userId,
        }),
        t("toast.exit.message"),
      );
    }

    function onAnyOutgoing(event: string, ...args: any[]) {
      console.log("[🔌 Socket] Outgoing event", event, args);
    }

    function onAnyIncoming(event: string, ...args: any[]) {
      console.log("[🔌 Socket] Incoming event", event, args);
    }

    function onUserAssigned(userId: string | null) {
      console.log("[🔌 Socket] User assigned", userId);
      if (userId) {
        storage.setItem("userId", userId);
      } else {
        storage.removeItem("userId");
      }
    }

    function onRoomBroadcast(broadcast: RoomBroadcast) {
      console.log("[🔌 Socket] Room broadcast", broadcast);
      const { toast, ts } = latest.current;
      toast(broadcast.type, ts(broadcast.title), ts(broadcast.message));
    }

    socket.on("connect", onConnect);
    socket.on("connect_error", onConnectError);
    socket.on("disconnect", onDisconnect);
    socket.on("on:room:changed", onRoomChanged);
    socket.on("on:room:gameover", onRoomGameOver);
    socket.on("on:user:assigned", onUserAssigned);
    socket.on("on:game:quit", onGameQuit);
    socket.on("on:room:broadcast", onRoomBroadcast);
    socket.on("on:room:gameover", onGameOver);
    socket.onAnyOutgoing(onAnyOutgoing);
    socket.onAny(onAnyIncoming);
    // The socket connects on import: if that finished before this effect ran, the
    // "connect" event is already past and would never take us off the loading screen.
    if (socket.connected) onConnect();

    return () => {
      socket.off("connect", onConnect);
      socket.off("connect_error", onConnectError);
      socket.off("disconnect", onDisconnect);
      socket.off("on:room:changed", onRoomChanged);
      socket.off("on:room:gameover", onRoomGameOver);
      socket.off("on:user:assigned", onUserAssigned);
      socket.off("on:room:broadcast", onRoomBroadcast);
      socket.off("on:game:quit", onGameQuit);
      socket.off("on:room:gameover", onGameOver);
      socket.offAnyOutgoing(onAnyOutgoing);
      socket.offAny(onAnyIncoming);
    };
  }, []);

  const openSpectatorJoinPopup = (intent: "entry" | "join") => {
    setSpectatorPopupIntent(intent);
    setShowSpectatorJoinPopup(true);
  };

  const spectatorPopup =
    showSpectatorJoinPopup && room ? (
      <SpectatorJoinPopup
        room={room}
        intent={spectatorPopupIntent}
        onDismiss={() => setShowSpectatorJoinPopup(false)}
      />
    ) : null;

  return (
    <SpectatorChrome
      room={room}
      onJoinAsPlayer={() => openSpectatorJoinPopup("join")}>
      {room?.game ? (
        <GameProvider
          room={room}
          state={room.game}
          parameters={room.gameParameters}
          isSpectator={room.isSpectator}>
          <BoardSelectionProvider>
            <MainMenuProvider>
              <BoardScaleProvider>
                <GameAnimationProvider>
                  <Board />
                </GameAnimationProvider>
              </BoardScaleProvider>
            </MainMenuProvider>
          </BoardSelectionProvider>
        </GameProvider>
      ) : (
        <OnboardingLayout
          withHeader={
            room?.players.find((player) => player.isMe) === undefined
          }>
          <BoardSelectionProvider>
            <OnboardingPages
              room={room}
              tryingToRejoin={tryingToRejoin}
              onSpectateSuccess={() => openSpectatorJoinPopup("entry")}
            />
          </BoardSelectionProvider>
        </OnboardingLayout>
      )}
      {spectatorPopup}
      {gameOverBroadcast && (
        <GameOverPopup
          gameOverBroadcast={gameOverBroadcast}
          onClose={() => setGameOverBroadcast(null)}
          onQuit={() =>
            socket.emit("quitGame", (response) => {
              if (response.status === 400)
                console.log(
                  "[🔌 Socket] Failed to quit game",
                  translateError(response.error),
                );
              if (response.status === 200) {
                console.log("[🔌 Socket] Game quit");
                setGameOverBroadcast(null);
              }
            })
          }
        />
      )}
    </SpectatorChrome>
  );
};

interface OnboardingPagesProps {
  room: Room | null;
  tryingToRejoin: boolean;
  onSpectateSuccess: () => void;
}

export const OnboardingPages = ({
  room,
  tryingToRejoin,
  onSpectateSuccess,
}: OnboardingPagesProps) => {
  const [subPage, setSubPage] = useState<
    | { type: "join"; code: string }
    | { type: "create" }
    | { type: "about" }
    | undefined
  >();

  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("code");
    if (code) {
      const url = new URL(window.location.href);
      url.searchParams.delete("code");
      window.history.replaceState({}, "", url.toString());
      setSubPage({ type: "join", code });
    }
  }, []);

  if (tryingToRejoin) {
    return <Loading />;
  }

  if (room) {
    return <StartStep room={room} />;
  }

  if (subPage?.type === "about") {
    return <About onClose={() => setSubPage(undefined)} />;
  }

  if (subPage?.type === "join") {
    return (
      <RoomJoinForm
        code={subPage.code}
        onSuccess={() => {
          setSubPage(undefined);
          onSpectateSuccess();
        }}
        onCancel={() => setSubPage(undefined)}
      />
    );
  }

  if (subPage?.type === "create") {
    return <CreateRoomForm onCancel={() => setSubPage(undefined)} />;
  }

  return (
    <RoomOptions
      onCreateRoom={() =>
        setTimeout(() => {
          setSubPage({ type: "create" });
        }, 30)
      }
      onAbout={() => {
        setTimeout(() => {
          setSubPage({ type: "about" });
        }, 30);
      }}
      onJoinRoom={() => {
        setTimeout(() => {
          setSubPage({ type: "join", code: "" });
        }, 30);
      }}
    />
  );
};
