import { Copy } from "@/icons/copy";
import { Crown } from "@/icons/crown";
import { Person } from "@/icons/person";
import { TeamIcon } from "@/icons/team-icon";
import {
  isBooleanParameterKey,
  isNumberParameterKey,
  isParameterKey,
  Team,
  type Requests,
  type Room,
  type RoomPlayer,
  type SelectionItem,
} from "@/shared/api";
import { cn } from "@/utils/cn";
import { socket } from "@/utils/socket";
import { Fragment, useRef, useState } from "react";
import { CardImage, CardType } from "../board/card";
import { usePromptContext } from "../board/contexts/prompt-context";
import { useToastContext } from "../board/contexts/toast-context";
import { Pile } from "../board/pile";
import { useTooltip, type Tooltip } from "../board/use-tooltip";
import { Button } from "../button";
import { DeckConfigPopup, type DeckTypes } from "./deck-config-popup";
import { CustomSetsPanel, MissingCustomSetsDialog } from "./custom-sets-panel";
import { CustomSetIcon } from "./custom-set-icon";
import { useCustomSets } from "@/utils/customCards";
import { useLanguageContext } from "../contexts/language-context";
import { Lock } from "@/icons/lock";
import React from "react";
import { SetIcon } from "@/icons/set-icon";
import { PlayerRestriction } from "@/icons/player-restriction";
import { Exit } from "@/icons/exit";

interface StartStepProps {
  room: Room;
}

export const StartStep = ({ room }: StartStepProps) => {
  const { ts, t, translateError } = useLanguageContext();
  const { gameParameters, isSpectator } = room;
  const { toast } = useToastContext();
  const { addPrompt, removePrompt } = usePromptContext();
  const loadGameInputRef = useRef<HTMLInputElement>(null);
  const loadParametersInputRef = useRef<HTMLInputElement>(null);
  const [deckPilePopup, setDeckPilePopup] = useState<DeckTypes | null>(null);
  // The room's custom sets: toggled beside the official sets.
  const customSets = useCustomSets();
  // A save whose custom sets the room doesn't have, waiting for the host's choice.
  const [missingCustomSets, setMissingCustomSets] = useState<{
    logs: string;
    sets: { id: string; name: string }[];
  } | null>(null);
  /** A custom set's card count and author, for its toggle's tooltip. */
  const customSetSummary = ({
    cardCount: count,
    author,
  }: {
    cardCount: number;
    author?: string;
  }) =>
    author
      ? count === 1
        ? t("customSets.setRow.summaryOneByAuthor", { count, author })
        : t("customSets.setRow.summaryOtherByAuthor", { count, author })
      : count === 1
        ? t("customSets.setRow.summaryOne", { count })
        : t("customSets.setRow.summaryOther", { count });

  const isHost = room.players.some((player) => player.isMe && player.isHost);

  const downloadTextFile = (content: string, filename: string) => {
    const blob = new Blob([content], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const onChangeGameParameter = (request: Requests.SetGameParameter) => {
    socket.emit("setGameParameter", request, (response) => {
      if (response.status === 400)
        toast(
          "error",
          t("startStep.gameParams.inputs.errorToast.title"),
          translateError(response.error),
        );
    });
  };

  const requestStart = async () => {
    socket.emit("start", (response) => {
      if (response.status === 400)
        toast(
          "error",
          t("startStep.startButton.errorToast.title"),
          translateError(response.error),
        );
    });
  };

  const onLoadGamePress = () => {
    loadGameInputRef.current?.click();
  };

  /**
   * Sends the saved logs. If the save uses custom sets the room doesn't have, nothing is loaded and the host is asked
   * whether to play without their images (MissingCustomSetsDialog), which sends the logs again.
   */
  const loadGame = (request: Requests.LoadGame) => {
    socket.emit("loadGame", request, (response) => {
      if (response.status === 409 && typeof request === "string") {
        setMissingCustomSets({
          logs: request,
          sets: response.missingCustomSets,
        });
        return;
      }
      if (response.status === 400 || response.status === 409)
        toast(
          "error",
          t("startStep.loadButton.errorToast.title"),
          translateError(response.error),
        );
    });
  };

  const onLoadGameFileSelected = (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const logs = reader.result;
      if (typeof logs !== "string") {
        toast(
          "error",
          t("startStep.loadButton.errorToast.title"),
          t("startStep.loadButton.errorToast.readErrorMessage"),
        );
        return;
      }

      loadGame(logs);
    };

    reader.onerror = () => {
      toast(
        "error",
        t("startStep.loadButton.errorToast.title"),
        t("startStep.loadButton.errorToast.readErrorMessage"),
      );
    };

    reader.readAsText(file);
    event.target.value = "";
  };

  const onLoadParametersPress = () => {
    loadParametersInputRef.current?.click();
  };

  const onLoadParametersFileSelected = (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const settings = reader.result;
      if (typeof settings !== "string") {
        toast(
          "error",
          t("startStep.gameParams.loadButton.errorToast.title"),
          t("startStep.gameParams.loadButton.errorToast.readErrorMessage"),
        );
        return;
      }

      socket.emit("loadGameParameters", settings, (response) => {
        if (response.status === 200) {
          toast(
            "success",
            t("startStep.gameParams.loadButton.successToast.title"),
            t("startStep.gameParams.loadButton.successToast.message"),
          );
        } else {
          toast(
            "error",
            t("startStep.gameParams.loadButton.errorToast.title"),
            translateError(response.error),
          );
        }
      });
    };

    reader.onerror = () => {
      toast(
        "error",
        t("startStep.gameParams.loadButton.errorToast.title"),
        t("startStep.gameParams.loadButton.errorToast.readErrorMessage"),
      );
    };

    reader.readAsText(file);
    event.target.value = "";
  };

  const onSaveParametersPress = () => {
    const now = new Date();
    const datePart = [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, "0"),
      String(now.getDate()).padStart(2, "0"),
    ].join("-");
    const timePart = [
      String(now.getHours()).padStart(2, "0"),
      String(now.getMinutes()).padStart(2, "0"),
      String(now.getSeconds()).padStart(2, "0"),
    ].join("-");
    const filename = `four-souls_settings_${datePart}_${timePart}.json`;

    downloadTextFile(JSON.stringify(gameParameters, null, 2), filename);
    toast(
      "success",
      t("startStep.gameParams.saveButton.successToast.title"),
      t("startStep.gameParams.saveButton.successToast.message", {
        filename: filename,
      }),
    );
  };

  const onResetPress = () => {
    socket.emit("resetGameParameters", (response) => {
      if (response.status === 400)
        toast(
          "error",
          t("startStep.gameParams.resetButton.errorToast.title"),
          translateError(response.error),
        );
    });
  };

  const onKickPlayerPress = (player: RoomPlayer) => {
    socket.emit("kickFromRoom", { name: player.name }, (response) => {
      if (response.status === 400)
        toast(
          "error",
          t("startStep.playerList.kickButton.errorToast.title"),
          translateError(response.error),
        );
    });
  };

  const onAddCopyPress = () => {
    const promptId = `add-copy-${Date.now()}`;
    const options: Extract<SelectionItem, { type: "string" }>[] =
      room.players.flatMap((player) => {
        if (player.isCopy) return [];
        return {
          type: "string",
          payload: player.name,
        };
      });

    if (options.length === 0) {
      return;
    }

    if (options.length === 1) {
      socket.emit(
        "makeCopyOfPlayer",
        { name: options[0].payload },
        (response) => {
          switch (response.status) {
            case 400:
              toast(
                "error",
                t("startStep.playerList.addCopyButton.errorToast.title"),
                translateError(response.error),
              );
              break;
          }
        },
      );
      return;
    }

    addPrompt({
      promptId,
      isUnique: false,
      prompt: t("startStep.playerList.addCopyButton.popup.title"),
      options,
      minCount: 1,
      maxCount: 1,
      onCancel: () => {
        removePrompt(promptId);
      },
      onSubmit: (selectedOptions) => {
        socket.emit(
          "makeCopyOfPlayer",
          { name: selectedOptions[0].payload },
          (response) => {
            switch (response.status) {
              case 400:
                toast(
                  "error",
                  t("startStep.playerList.addCopyButton.errorToast.title"),
                  translateError(response.error),
                );
                break;
              case 200:
                removePrompt(promptId);
                break;
            }
          },
        );
      },
    });
  };

  const onLeaveRoomPress = () => {
    socket.emit("leaveRoom", (response) => {
      if (response.status === 400)
        toast(
          "error",
          t("startStep.playerList.leaveButton.errorToast.title"),
          translateError(response.error),
        );
    });
  };

  const onTeamSelectionPress = (user: RoomPlayer, team: Team) => {
    socket.emit("setTeam", { name: user.name, team }, (response) => {
      if (response.status === 400)
        toast(
          "error",
          t("startStep.playerList.teams.joinTeamButton.errorToast.title"),
          translateError(response.error),
        );
    });
  };

  const onCharacterSelectionPress = (user: RoomPlayer) => {
    addPrompt({
      promptId: "character-selection",
      isUnique: false,
      prompt: t("startStep.playerList.selectCharacterButton.popup.title"),
      options: room.characters.map((character) => ({
        type: "character",
        payload: character,
      })),
      minCount: 1,
      maxCount: 1,
      onSubmit: (selectedOptions) => {
        socket.emit(
          "selectCharacter",
          { name: user.name, character: selectedOptions[0].payload },
          (response) => {
            if (response.status === 400)
              toast(
                "error",
                t(
                  "startStep.playerList.selectCharacterButton.errorToast.title",
                ),
                translateError(response.error),
              );
          },
        );
        removePrompt("character-selection");
      },
      onCancel: () => {
        removePrompt("character-selection");
      },
    });
  };

  const onSetJoinPermission = (value: boolean) => {
    socket.emit("setJoinPermission", value, (response) => {
      if (response.status === 400)
        toast(
          "error",
          t("startStep.playerList.selectCharacterButton.errorToast.title"),
          translateError(response.error),
        );
    });
  };

  const playerSlots = Array.from({ length: 4 }).map<RoomPlayer | undefined>(
    (_, index) => room.players[index] ?? undefined,
  );

  return (
    <div
      className={cn(
        "grid h-full gap-4 p-4 max-[75rem]:h-auto max-[75rem]:grid-rows-none",
        isSpectator
          ? "grid-rows-[250px_calc(100vh-250px-3em-92px)]"
          : "grid-rows-[250px_calc(100vh-250px-3em)]",
      )}>
      <div className="flex place-items-center justify-between gap-18 rounded-lg border-2 border-space-400 bg-space p-6 max-[75rem]:grid max-[75rem]:grid-cols-1 max-[75rem]:justify-center max-[75rem]:gap-x-8 max-[75rem]:gap-y-18 max-[75rem]:py-16 max-[75rem]:min-[28.0625rem]:grid-cols-[auto_auto]">
        <div className="flex flex-col gap-2">
          <div className="flex place-items-center gap-4">
            <Button
              label={<Exit className="size-8 -scale-x-100" />}
              onClick={isSpectator ? () => {} : onLeaveRoomPress}
              theme="onSpace"
              className="size-14 p-2"
              tooltip={{
                title: t("common.leaveButton"),
                enabled: true,
              }}
              disabled={isSpectator}
            />
            <div className="flex flex-col items-start">
              <p className="font-main text-lg">
                {t("startStep.roomInfo.title")}
              </p>
              <p
                className="cursor-pointer text-3xl font-bold"
                onClick={
                  room.isJoinAllowed
                    ? () => {
                        navigator.clipboard.writeText(room.id);
                        toast(
                          "success",
                          t(
                            "startStep.roomInfo.copyCodeButton.successToast.title",
                          ),
                          t(
                            "startStep.roomInfo.copyCodeButton.successToast.message",
                          ),
                        );
                      }
                    : undefined
                }>
                {t("startStep.roomInfo.copyCodeButton.label", {
                  code: room.id,
                })}
              </p>
            </div>
          </div>

          <div className="flex gap-2">
            <Button
              label={t("startStep.roomInfo.copyLinkButton.label")}
              hotkey="c"
              onClick={() => {
                if (isSpectator) return;
                const currentUrl = new URL(window.location.href);
                const link = new URL(`/?code=${room.id}`, currentUrl.origin);
                navigator.clipboard.writeText(link.toString());
                toast(
                  "success",
                  t("startStep.roomInfo.copyLinkButton.successToast.title"),
                  t("startStep.roomInfo.copyLinkButton.successToast.message"),
                );
              }}
              disabled={isSpectator}
              theme="onSpace"
            />
            <Button
              label={<Lock isLocked={!room.isJoinAllowed} />}
              theme="onSpace"
              disabled={!isHost || isSpectator}
              className="size-10 p-2"
              tooltip={{
                title: room.isJoinAllowed ? "Room unlocked" : "Room locked",
                content: room.isJoinAllowed
                  ? "New players can join"
                  : "No new players can join",
                enabled: true,
              }}
              active={!room.isJoinAllowed}
              onClick={() => onSetJoinPermission(!room.isJoinAllowed)}
            />
          </div>
        </div>

        <div className="flex gap-8 max-[75rem]:order-last max-[75rem]:justify-self-center max-[50rem]:grid max-[50rem]:grid-cols-1 max-[75rem]:min-[28.0625rem]:col-span-2 max-[50rem]:min-[28.0625rem]:grid-cols-2">
          {playerSlots.map((player, index) => (
            <PlayerCard
              key={index}
              player={player}
              actions={
                player?.isMe && !isSpectator
                  ? {
                      onTeamSelectionPress: (team: Team) =>
                        onTeamSelectionPress(player, team),
                      onCharacterSelectionPress: () =>
                        onCharacterSelectionPress(player),
                      delete: player.isCopy
                        ? {
                            label: t("startStep.playerList.removeButton.label"),
                            onClick: () => onKickPlayerPress(player),
                          }
                        : undefined,
                    }
                  : player && isHost && (!player.isMe || player.isCopy)
                    ? {
                        delete: {
                          label: player.isCopy
                            ? t("startStep.playerList.removeButton.label")
                            : player.isMe
                              ? t("common.leaveButton")
                              : t("startStep.playerList.kickButton.label"),
                          onClick: () => onKickPlayerPress(player),
                        },
                      }
                    : undefined
              }
              onAddCopy={
                !player &&
                isHost &&
                !isSpectator &&
                index === room.players.length
                  ? onAddCopyPress
                  : undefined
              }
              index={index + 1}
            />
          ))}
        </div>
        <div className="flex flex-col gap-4">
          <Button
            onClick={requestStart}
            hotkey="enter"
            label={t("startStep.startButton.label")}
            className="p-4 px-8 text-lg"
            disabled={!isHost || isSpectator}
            theme="onSpace"
            tooltip={{
              title: t("startStep.startButton.nonHostTooltip.title"),
              content: t("startStep.startButton.nonHostTooltip.message"),
              enabled: !isHost || isSpectator,
            }}
          />
          {isHost && !isSpectator && (
            <>
              <Button
                onClick={onLoadGamePress}
                hotkey="l"
                label={t("startStep.loadButton.label")}
                className="w-full"
                theme="onSpace"
              />
              <input
                ref={loadGameInputRef}
                type="file"
                accept=".json"
                className="hidden"
                onChange={onLoadGameFileSelected}
              />
              <input
                ref={loadParametersInputRef}
                type="file"
                accept=".json"
                className="hidden"
                onChange={onLoadParametersFileSelected}
              />
            </>
          )}
        </div>
      </div>
      <div className="grid grid-cols-[auto_1fr] place-items-center gap-18 rounded-lg border-2 border-space-400 bg-space p-6 max-lg:grid-cols-1 max-lg:pt-16">
        <div className="h-full overflow-auto pr-6 max-lg:order-last max-sm:pr-0">
          <h2 className="font-main text-2xl font-bold">
            {t("startStep.gameParams.title")}
          </h2>
          <div className="mt-4 mb-16 flex gap-4">
            <Button
              onClick={onSaveParametersPress}
              label={t("startStep.gameParams.saveButton.label")}
              className="flex-1"
              theme="onSpace"
            />
            <Button
              onClick={onResetPress}
              label={t("startStep.gameParams.resetButton.label")}
              className="flex-1"
              theme="onSpace"
              disabled={!isHost || isSpectator}
              tooltip={{
                title: t(
                  "startStep.gameParams.resetButton.nonHostTooltip.title",
                ),
                content: t(
                  "startStep.gameParams.resetButton.nonHostTooltip.message",
                ),
                enabled: !isHost || isSpectator,
              }}
            />
            <Button
              onClick={onLoadParametersPress}
              label={t("startStep.gameParams.loadButton.label")}
              className="flex-1"
              theme="onSpace"
              disabled={!isHost || isSpectator}
              tooltip={{
                title: t(
                  "startStep.gameParams.loadButton.nonHostTooltip.title",
                ),
                content: t(
                  "startStep.gameParams.loadButton.nonHostTooltip.message",
                ),
                enabled: !isHost || isSpectator,
              }}
            />
          </div>
          <CustomSetsPanel room={room} canEdit={isHost && !isSpectator} />
          <div className="grid grid-cols-[auto_auto] items-center gap-x-12 gap-y-6">
            {Object.keys(gameParameters)
              .filter(isParameterKey)
              .map((parameter) => (
                <Fragment key={parameter}>
                  {isBooleanParameterKey(parameter) ? (
                    <>
                      <p>{ts(gameParameters[parameter].translationKey)}</p>
                      <BooleanInput
                        value={gameParameters[parameter].value}
                        onChange={(value) => {
                          onChangeGameParameter({
                            parameter: parameter,
                            value,
                          });
                        }}
                        disabled={!isHost || isSpectator}
                      />
                    </>
                  ) : (
                    isNumberParameterKey(parameter) && (
                      <>
                        <p>{ts(gameParameters[parameter].translationKey)}</p>
                        <NumericInput
                          value={gameParameters[parameter].value}
                          replaceZeroWith={
                            gameParameters[parameter].replaceZeroWith
                          }
                          onChange={(value) => {
                            onChangeGameParameter({
                              parameter: parameter,
                              value,
                            });
                          }}
                          disabled={!isHost || isSpectator}
                        />
                      </>
                    )
                  )}
                </Fragment>
              ))}
          </div>
        </div>

        <div className="flex h-full w-full flex-col place-content-center-safe place-items-center gap-24 overflow-auto max-lg:pt-4">
          <div className="flex grid-cols-12 flex-wrap justify-center gap-x-12 gap-y-6 max-xl:gap-x-8 max-lg:gap-x-4">
            {gameParameters.decksConfig.useB2Cards && (
              <>
                <BooleanInput
                  value={gameParameters.decksConfig.useB2Cards.value}
                  label={
                    <SetIcon
                      set="b2"
                      className={cn(
                        "size-7",
                        gameParameters.decksConfig.useB2Cards.value
                          ? "text-taupe-900"
                          : "text-space/40",
                      )}
                    />
                  }
                  tooltip={{
                    title: ts(
                      gameParameters.decksConfig.useB2Cards.translationKey,
                    ),
                    content: t(
                      "startStep.gameParams.helpButton.useBaseGameCards",
                    ),
                    enabled: true,
                  }}
                  onChange={(value) =>
                    onChangeGameParameter({
                      parameter: "decksConfig",
                      value: {
                        useB2Cards: {
                          text: gameParameters.decksConfig.useB2Cards!.text,
                          translationKey:
                            gameParameters.decksConfig.useB2Cards!
                              .translationKey,
                          value,
                        },
                      },
                    })
                  }
                  disabled={!isHost || isSpectator}
                />
              </>
            )}
            {gameParameters.decksConfig.useFSP2Cards && (
              <>
                <BooleanInput
                  value={gameParameters.decksConfig.useFSP2Cards.value}
                  label={
                    <SetIcon
                      set="fsp2"
                      className={cn(
                        "size-7",
                        gameParameters.decksConfig.useFSP2Cards.value
                          ? "text-taupe-900"
                          : "text-space/40",
                      )}
                    />
                  }
                  tooltip={{
                    title: ts(
                      gameParameters.decksConfig.useFSP2Cards.translationKey,
                    ),
                    content: t(
                      "startStep.gameParams.helpButton.useExpansionCards",
                      { expansionName: "Four Souls+" },
                    ),
                    enabled: true,
                  }}
                  onChange={(value) =>
                    onChangeGameParameter({
                      parameter: "decksConfig",
                      value: {
                        useFSP2Cards: {
                          text: gameParameters.decksConfig.useFSP2Cards!.text,
                          translationKey:
                            gameParameters.decksConfig.useFSP2Cards!
                              .translationKey,
                          value,
                        },
                      },
                    })
                  }
                  disabled={!isHost || isSpectator}
                />
              </>
            )}
            {gameParameters.decksConfig.useG2Cards && (
              <>
                <BooleanInput
                  value={gameParameters.decksConfig.useG2Cards.value}
                  label={
                    <SetIcon
                      set="g2"
                      className={cn(
                        "size-7",
                        gameParameters.decksConfig.useG2Cards.value
                          ? "text-taupe-900"
                          : "text-space/40",
                      )}
                    />
                  }
                  onChange={(value) =>
                    onChangeGameParameter({
                      parameter: "decksConfig",
                      value: {
                        useG2Cards: {
                          text: gameParameters.decksConfig.useG2Cards!.text,
                          translationKey:
                            gameParameters.decksConfig.useG2Cards!
                              .translationKey,
                          value,
                        },
                      },
                    })
                  }
                  tooltip={{
                    title: ts(
                      gameParameters.decksConfig.useG2Cards.translationKey,
                    ),
                    content: t(
                      "startStep.gameParams.helpButton.useExpansionCards",
                      { expansionName: "Gold Box V2" },
                    ),
                    enabled: true,
                  }}
                  disabled={!isHost || isSpectator}
                />
              </>
            )}
            {gameParameters.decksConfig.useRCards && (
              <>
                <BooleanInput
                  label={
                    <SetIcon
                      set="r"
                      className={cn(
                        "size-6",
                        gameParameters.decksConfig.useRCards.value
                          ? "text-taupe-900"
                          : "text-space/40",
                      )}
                    />
                  }
                  value={gameParameters.decksConfig.useRCards.value}
                  onChange={(value) =>
                    onChangeGameParameter({
                      parameter: "decksConfig",
                      value: {
                        useRCards: {
                          text: gameParameters.decksConfig.useRCards!.text,
                          translationKey:
                            gameParameters.decksConfig.useRCards!
                              .translationKey,
                          value,
                        },
                      },
                    })
                  }
                  tooltip={{
                    title: ts(
                      gameParameters.decksConfig.useRCards.translationKey,
                    ),
                    content: t(
                      "startStep.gameParams.helpButton.useExpansionCards",
                      { expansionName: "Requiem" },
                    ),
                    enabled: true,
                  }}
                  disabled={!isHost || isSpectator}
                />
              </>
            )}
            {gameParameters.decksConfig.useBOXCards && (
              <>
                <BooleanInput
                  label={
                    <SetIcon
                      set="box"
                      className={cn(
                        "size-6",
                        gameParameters.decksConfig.useBOXCards.value
                          ? "text-taupe-900"
                          : "text-space/40",
                      )}
                    />
                  }
                  value={gameParameters.decksConfig.useBOXCards.value}
                  onChange={(value) =>
                    onChangeGameParameter({
                      parameter: "decksConfig",
                      value: {
                        useBOXCards: {
                          text: gameParameters.decksConfig.useBOXCards!.text,
                          translationKey:
                            gameParameters.decksConfig.useBOXCards!
                              .translationKey,
                          value,
                        },
                      },
                    })
                  }
                  tooltip={{
                    title: ts(
                      gameParameters.decksConfig.useBOXCards.translationKey,
                    ),
                    content: t(
                      "startStep.gameParams.helpButton.useExpansionCards",
                      { expansionName: "The Unboxing of Isaac" },
                    ),
                    enabled: true,
                  }}
                  disabled={!isHost || isSpectator}
                />
              </>
            )}
            {gameParameters.decksConfig.useRWZCards && (
              <>
                <BooleanInput
                  label={
                    <SetIcon
                      set="rwz"
                      className={cn(
                        "size-6",
                        gameParameters.decksConfig.useRWZCards.value
                          ? "text-taupe-900"
                          : "text-space/40",
                      )}
                    />
                  }
                  value={gameParameters.decksConfig.useRWZCards.value}
                  onChange={(value) =>
                    onChangeGameParameter({
                      parameter: "decksConfig",
                      value: {
                        useRWZCards: {
                          text: gameParameters.decksConfig.useRWZCards!.text,
                          translationKey:
                            gameParameters.decksConfig.useRWZCards!
                              .translationKey,
                          value,
                        },
                      },
                    })
                  }
                  tooltip={{
                    title: ts(
                      gameParameters.decksConfig.useRWZCards.translationKey,
                    ),
                    content: t(
                      "startStep.gameParams.helpButton.useExpansionCards",
                      { expansionName: "Requiem Warp Zone" },
                    ),
                    enabled: true,
                  }}
                  disabled={!isHost || isSpectator}
                />
              </>
            )}
            {customSets.map((set) => (
              <BooleanInput
                key={set.summary.id}
                value={set.summary.enabled}
                label={
                  <>
                    <CustomSetIcon
                      name={set.summary.name}
                      className={cn(
                        "size-7",
                        set.summary.enabled ? "text-taupe-900" : "text-space/40",
                      )}
                    />
                    <span className="sr-only">{set.summary.name}</span>
                  </>
                }
                tooltip={{
                  title: set.summary.name,
                  content: `${customSetSummary(set.summary)} ${t("customSets.setRow.howTo")}`,
                  enabled: true,
                }}
                onChange={(enabled) =>
                  socket.emit(
                    "setCustomSetEnabled",
                    { setId: set.summary.id, enabled },
                    (response) => {
                      if (response.status !== 200)
                        toast(
                          "error",
                          t("customSets.errorToast.title"),
                          translateError(response.error),
                        );
                    },
                  )
                }
                disabled={!isHost || isSpectator}
              />
            ))}
            {gameParameters.decksConfig.nbPlayerCardRestriction && (
              <>
                <BooleanInput
                  label={
                    <PlayerRestriction
                      className={cn(
                        "size-7",
                        gameParameters.decksConfig.nbPlayerCardRestriction.value
                          ? "text-taupe-900"
                          : "text-space/40",
                      )}
                    />
                  }
                  value={
                    gameParameters.decksConfig.nbPlayerCardRestriction.value
                  }
                  onChange={(value) =>
                    onChangeGameParameter({
                      parameter: "decksConfig",
                      value: {
                        nbPlayerCardRestriction: {
                          text: gameParameters.decksConfig
                            .nbPlayerCardRestriction!.text,
                          translationKey:
                            gameParameters.decksConfig.nbPlayerCardRestriction!
                              .translationKey,
                          value,
                        },
                      },
                    })
                  }
                  tooltip={{
                    title: ts(
                      gameParameters.decksConfig.nbPlayerCardRestriction
                        .translationKey,
                    ),
                    content: t(
                      "startStep.gameParams.helpButton.nbPlayerCardRestriction",
                    ),
                    enabled: true,
                  }}
                  disabled={!isHost || isSpectator}
                />
              </>
            )}
            <BooleanInput
              label={
                <CardImage card={CardType.BonusSoul} sizes="2em"></CardImage>
              }
              value={gameParameters.decksConfig.useBonusSouls.value}
              onChange={(value) =>
                onChangeGameParameter({
                  parameter: "decksConfig",
                  value: {
                    useBonusSouls: {
                      text: gameParameters.decksConfig.useBonusSouls.text,
                      translationKey:
                        gameParameters.decksConfig.useBonusSouls.translationKey,
                      value,
                    },
                  },
                })
              }
              disabled={!isHost || isSpectator}
            />
            {gameParameters.decksConfig.useRooms && (
              <>
                <BooleanInput
                  label={
                    <CardImage
                      card={CardType.RoomCard}
                      sizes="4em"
                      orientation="landscape"></CardImage>
                  }
                  value={gameParameters.decksConfig.useRooms.value}
                  onChange={(value) =>
                    onChangeGameParameter({
                      parameter: "decksConfig",
                      value: {
                        useRooms: {
                          text: gameParameters.decksConfig.useRooms!.text,
                          translationKey:
                            gameParameters.decksConfig.useRooms!.translationKey,
                          value,
                        },
                      },
                    })
                  }
                  disabled={!isHost || isSpectator}
                />
              </>
            )}
          </div>
          <div className="flex flex-wrap items-end justify-center gap-x-24 gap-y-16 max-xl:gap-x-16">
            <DeckPile
              type={CardType.CharacterCard}
              label={t("startStep.gameParams.decks.character")}
              count={gameParameters.decksConfig.character.total}
              onClick={() => setDeckPilePopup(CardType.CharacterCard)}
            />
            <DeckPile
              type={CardType.TreasureCard}
              label={t("startStep.gameParams.decks.treasure")}
              count={gameParameters.decksConfig.treasure.total}
              onClick={() => setDeckPilePopup(CardType.TreasureCard)}
            />
            <DeckPile
              type={CardType.LootCard}
              label={t("startStep.gameParams.decks.loot")}
              count={gameParameters.decksConfig.loot.total}
              onClick={() => setDeckPilePopup(CardType.LootCard)}
            />
            <DeckPile
              type={CardType.MonsterCard}
              label={t("startStep.gameParams.decks.monster")}
              count={gameParameters.decksConfig.monster.total}
              onClick={() => setDeckPilePopup(CardType.MonsterCard)}
            />
            {gameParameters.decksConfig.bsoul && (
              <DeckPile
                type={CardType.BonusSoul}
                label={t("startStep.gameParams.decks.bsoul")}
                count={gameParameters.decksConfig.bsoul.total}
                onClick={() => setDeckPilePopup(CardType.BonusSoul)}
              />
            )}
            {gameParameters.decksConfig.room && (
              <DeckPile
                type={CardType.RoomCard}
                label={t("startStep.gameParams.decks.room")}
                count={gameParameters.decksConfig.room.total}
                onClick={() => setDeckPilePopup(CardType.RoomCard)}
              />
            )}
          </div>
        </div>
      </div>
      {deckPilePopup && gameParameters.decksConfig[deckPilePopup] && (
        <DeckConfigPopup
          type={deckPilePopup}
          cards={gameParameters.decksConfig[deckPilePopup].cards}
          onClose={() => setDeckPilePopup(null)}
          editable={isHost && !isSpectator}
          gameParameters={gameParameters}
        />
      )}
      {missingCustomSets && (
        <MissingCustomSetsDialog
          sets={missingCustomSets.sets}
          onPlayWithoutImages={() => {
            setMissingCustomSets(null);
            loadGame({ logs: missingCustomSets.logs, withoutImages: true });
          }}
          onCancel={() => setMissingCustomSets(null)}
        />
      )}
    </div>
  );
};

const DeckPile = ({
  type,
  count,
  label,
  onClick,
}: {
  type: CardType;
  label: string;
  count: number;
  onClick: () => void;
}) => {
  return (
    <div className="flex flex-col items-center gap-4">
      <Pile
        topCardClassName={cn(
          count === 0 &&
            "bg-space-500/30 inset-shadow-sm inset-shadow-black shadow-none",
        )}
        cards={Array.from({ length: count }).map(() => type)}
        orientation={type === CardType.RoomCard ? "landscape" : "portrait"}
        onClickTopCard={onClick}
      />
      <p className="text-center font-main">{`${label} (${count})`}</p>
    </div>
  );
};

const PlayerCard = ({
  player,
  actions,
  onAddCopy,
  index,
}: {
  player?: RoomPlayer;
  actions?: {
    onCharacterSelectionPress?: () => void;
    onTeamSelectionPress?: (team: Team) => void;
    delete?: { label: string; onClick: () => void };
  };
  onAddCopy?: () => void;
  index: number;
}) => {
  const { t } = useLanguageContext();
  const { revealProps } = useTooltip({
    title: t("startStep.playerList.selectCharacterButton.tooltip.title"),
    content: t("startStep.playerList.selectCharacterButton.tooltip.message"),
    enabled: actions?.onCharacterSelectionPress !== undefined,
  });

  return (
    <div className="flex shrink-0 flex-col items-center">
      {player ? (
        <div className="flex items-center gap-2">
          <div className="flex flex-col justify-center gap-1">
            <TeamButton
              team={Team.Team1}
              active={player.team === Team.Team1}
              onClick={actions?.onTeamSelectionPress}
              player={player}
            />
            <TeamButton
              team={Team.Team2}
              active={player.team === Team.Team2}
              onClick={actions?.onTeamSelectionPress}
              player={player}
            />
            <TeamButton
              team={Team.Team3}
              active={player.team === Team.Team3}
              onClick={actions?.onTeamSelectionPress}
              player={player}
            />
            <TeamButton
              onClick={actions?.onTeamSelectionPress}
              team={Team.Team4}
              active={player.team === Team.Team4}
              player={player}
            />
          </div>
          <div className="relative">
            <div {...revealProps}>
              {player.character.character === "random" ? (
                <div className="grid items-center gap-2">
                  <CardImage
                    card={CardType.CharacterCard}
                    sizes="7em"
                    className={cn(
                      "col-start-1 row-start-1 w-28 shadow-lg/30",
                      actions?.onCharacterSelectionPress && "cursor-pointer",
                    )}
                    onClick={actions?.onCharacterSelectionPress}
                  />
                  <p className="pointer-events-none col-start-1 row-start-1 touch-none text-center font-main text-[400%] font-bold text-black uppercase text-shadow-amber-50 text-shadow-lg">
                    ?
                  </p>
                </div>
              ) : (
                <CardImage
                  card={{ slug: player.character.character }}
                  sizes="7em"
                  className={cn(
                    "w-28 shadow-lg/30",
                    actions?.onCharacterSelectionPress && "cursor-pointer",
                  )}
                  onClick={actions?.onCharacterSelectionPress}
                />
              )}
            </div>
            {actions?.delete && (
              <Button
                type="button"
                theme="onSpace"
                className="absolute top-1 right-1 size-6 rounded-full p-0 text-lg leading-none shadow-md"
                label={
                  <>
                    <span aria-hidden="true">×</span>
                    <span className="sr-only">{actions.delete.label}</span>
                  </>
                }
                onClick={actions.delete.onClick}
                tooltip={{
                  title: actions.delete.label,
                  enabled: true,
                }}
              />
            )}
          </div>
        </div>
      ) : onAddCopy ? (
        <Button
          hotkey="a"
          label={
            <span className="flex flex-col items-center gap-2">
              <Copy className="size-8" />
              {t("startStep.playerList.addCopyButton.label")}
            </span>
          }
          onClick={onAddCopy}
          theme="onSpace"
          className="aspect-750/1024 h-auto w-32 flex-col px-2 text-center text-sm whitespace-normal"
        />
      ) : (
        <div className="aspect-750/1024 w-28 place-content-center rounded-md bg-space-500/30 inset-shadow-sm inset-shadow-black">
          <p className="text-center text-6xl font-bold text-space-400/30">
            {index}
          </p>
        </div>
      )}
      <div
        className="mt-1 ml-10 flex h-8 items-center gap-1 font-bold"
        title={
          player?.isCopy
            ? t("startStep.playerList.hoverName.copy", {
                playerName: player.name,
              })
            : player?.isHost
              ? t("startStep.playerList.hoverName.host", {
                  playerName: player.name,
                })
              : undefined
        }>
        {player && (
          <>
            {player.isCopy ? (
              <Copy className="size-4" />
            ) : player.isHost ? (
              <Crown className="size-4" />
            ) : (
              <Person className="size-4" />
            )}
            {player.name}
          </>
        )}
      </div>
    </div>
  );
};

const TeamButton = ({
  team,
  active,
  onClick,
  player,
}: {
  team: Team;
  active: boolean;
  onClick?: (team: Team) => void;
  player: RoomPlayer;
}) => {
  const { t } = useLanguageContext();
  const isDisabled = onClick === undefined;

  const teamNames: Record<Team, string> = {
    [Team.Team1]: t("common.teams.heart"),
    [Team.Team2]: t("common.teams.coin"),
    [Team.Team3]: t("common.teams.pill"),
    [Team.Team4]: t("common.teams.bomb"),
  };
  return (
    <Button
      onClick={() => onClick?.(team)}
      label={<TeamIcon team={team} className="size-5 shrink-0" />}
      active={active}
      tooltip={{
        title: t("common.currentTeam", { team: teamNames[team] }),
        content:
          active && player.isMe
            ? t("startStep.playerList.teams.hoverSelfSelected", {
                team: teamNames[team],
              })
            : active
              ? t("startStep.playerList.teams.hoverPlayerSelected", {
                  player: player.name,
                  team: teamNames[team],
                })
              : t("startStep.playerList.teams.joinTeamButton.label"),
        enabled: player.isMe || active,
      }}
      theme="onSpace"
      className={cn(
        "size-8",
        isDisabled &&
          (active ? "opacity-100 filter-none" : "opacity-20 filter-none"),
      )}
      disabled={isDisabled}
    />
  );
};

const NumericInput = ({
  value,
  replaceZeroWith,
  onChange,
  disabled,
}: {
  value: number;
  replaceZeroWith: string | undefined;
  onChange: (value: number) => void;
  disabled: boolean;
}) => {
  const { t } = useLanguageContext();
  return (
    <div className="flex items-center justify-end">
      <Button
        onClick={() => onChange(value - 1)}
        label={t("startStep.gameParams.inputs.numeric.decreaseButton")}
        className="rounded-r-none font-sans font-bold shadow-none"
        theme="onSpace"
        disabled={disabled}
        tooltip={{
          title: t("startStep.gameParams.inputs.numeric.nonHostTooltip.title"),
          content: t(
            "startStep.gameParams.inputs.numeric.nonHostTooltip.message",
          ),
          enabled: disabled,
        }}
      />
      <p className="flex h-10 min-w-13 items-center justify-center border-y-2 border-space-500 text-center font-bold">
        {value === 0 && replaceZeroWith !== undefined ? replaceZeroWith : value}
      </p>
      <Button
        onClick={() => onChange(value + 1)}
        label={t("startStep.gameParams.inputs.numeric.increaseButton")}
        className="rounded-l-none font-sans font-bold shadow-none"
        theme="onSpace"
        disabled={disabled}
        tooltip={{
          title: t("startStep.gameParams.inputs.numeric.nonHostTooltip.title"),
          content: t(
            "startStep.gameParams.inputs.numeric.nonHostTooltip.message",
          ),
          enabled: disabled,
        }}
      />
    </div>
  );
};

export const BooleanInput = ({
  value,
  onChange,
  disabled,
  label,
  tooltip,
}: {
  value: boolean;
  onChange: (value: boolean) => void;
  disabled: boolean;
  label?: React.ReactNode;
  tooltip?: Tooltip;
}) => {
  const { t } = useLanguageContext();
  return (
    <Button
      onClick={() => onChange(!value)}
      label={
        label === undefined
          ? value
            ? t("startStep.gameParams.inputs.boolean.enableButton")
            : t("startStep.gameParams.inputs.boolean.disableButton")
          : label
      }
      active={value}
      className={cn(
        "font-main font-bold",
        !value && !disabled && "text-space/40",
      )}
      theme="onSpace"
      disabled={disabled}
      tooltip={
        tooltip === undefined
          ? {
              title: t(
                "startStep.gameParams.inputs.boolean.nonHostTooltip.title",
              ),
              content: t(
                "startStep.gameParams.inputs.boolean.nonHostTooltip.message",
              ),
              enabled: disabled,
            }
          : tooltip
      }
    />
  );
};
