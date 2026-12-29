import { Checkbox } from "@/icons/checkbox";
import { Download } from "@/icons/download";
import { Reply } from "@/icons/reply";
import type {
  AdminCustomSetSubmission,
  AdminMessage,
  AdminResponse,
  AdminRoom,
  CustomSetSubmissionStatus,
} from "@/shared/api";
import { downloadCustomSetSubmission } from "@/utils/customSetRequests";
import { socket } from "@/utils/socket";
import { storage } from "@/utils/storage";
import { useEffect, useMemo, useState } from "react";
import {
  ReplyProvider,
  useReplyContext,
} from "../admin/contexts/reply-context";
import { LoginForm } from "../admin/login-form";
import { useToastContext } from "../board/contexts/toast-context";
import { Button } from "../button";
import { OnboardingLayout } from "../onboarding-layout";
import { useLanguageContext } from "../contexts/language-context";
import { Eye } from "@/icons/eye";

export const AdminPage = () => {
  const { translateError } = useLanguageContext();
  const [adminResponse, setAdminResponse] = useState<AdminResponse | null>(
    null,
  );

  useEffect(() => {
    function onConnect() {
      const adminPassword = storage.getItem("adminPassword");

      if (!adminPassword) {
        return;
      }

      socket.emit("adminLogin", { password: adminPassword }, (response) => {
        if (response.status === 400)
          console.log(
            "[🔌 Socket] Failed to login as admin",
            translateError(response.error),
          );
      });
    }

    function onConnectError(error: any) {
      console.error("[🔌 Socket] Failed to connect to socket", error);
    }

    function onDisconnect() {
      console.log("[🔌 Socket] Disconnected from socket");
    }

    function onAdminChanged(adminResponse: AdminResponse | null) {
      console.log("[🔌 Socket] Admin response changed", adminResponse);
      setAdminResponse(adminResponse);
    }

    function onAnyOutgoing(event: string, ...args: any[]) {
      console.log("[🔌 Socket] Outgoing event", event, args);
    }

    function onAnyIncoming(event: string, ...args: any[]) {
      console.log("[🔌 Socket] Incoming event", event, args);
    }

    socket.on("connect", onConnect);
    socket.on("connect_error", onConnectError);
    socket.on("disconnect", onDisconnect);
    socket.on("on:admin:changed", onAdminChanged);
    socket.onAnyOutgoing(onAnyOutgoing);
    socket.onAny(onAnyIncoming);
    // Connected before this effect ran: the "connect" event will not come again.
    if (socket.connected) onConnect();

    return () => {
      socket.off("connect", onConnect);
      socket.off("connect_error", onConnectError);
      socket.off("disconnect", onDisconnect);
      socket.off("on:admin:changed", onAdminChanged);
      socket.offAnyOutgoing(onAnyOutgoing);
      socket.offAny(onAnyIncoming);
    };
  }, []);

  return (
    <>
      {adminResponse ? (
        <OnboardingLayout withHeader={false}>
          <ReplyProvider>
            <AdminPostLoginPage adminResponse={adminResponse} />
          </ReplyProvider>
        </OnboardingLayout>
      ) : (
        <LoginForm />
      )}
    </>
  );
};

export const AdminPostLoginPage = ({
  adminResponse: data,
}: {
  adminResponse: AdminResponse;
}) => {
  const { translateError } = useLanguageContext();
  const { toast } = useToastContext();
  const { openReplyPopup } = useReplyContext();
  const { rooms } = data;
  const [displayingResolved, setDisplayingResolved] = useState(false);
  const [displayingHandled, setDisplayingHandled] = useState(false);

  function handleSubmissionStatus(
    submission: AdminCustomSetSubmission,
    status: CustomSetSubmissionStatus,
  ): void {
    socket.emit(
      "adminChangeSubmissionStatus",
      { id: submission.id, status },
      (response) => {
        if (response.status === 400)
          toast(
            "error",
            "Failed to change the submission's status",
            translateError(response.error),
          );
      },
    );
  }

  async function handleDownloadSubmission(
    submission: AdminCustomSetSubmission,
  ): Promise<void> {
    const file = await downloadCustomSetSubmission(submission.id);
    if (!(file instanceof Blob)) {
      toast("error", "Failed to download the set", translateError(file));
      return;
    }
    const url = window.URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${submission.setId}-${submission.id}.fscards`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
  }

  const submissions = useMemo(
    () =>
      data.submissions.filter(
        (submission) =>
          displayingHandled ||
          submission.status === "new" ||
          submission.status === "reviewed",
      ),
    [data.submissions, displayingHandled],
  );

  function handleStatusChange(message: AdminMessage): void {
    socket.emit(
      "adminChangeMessageStatus",
      { id: message.id, resolved: !message.resolved },
      (response) => {
        if (response.status === 400)
          toast(
            "error",
            "Failed to change message status",
            translateError(response.error),
          );
      },
    );
  }

  function handleDownloadLogs(message: AdminMessage): void {
    socket.emit("adminGetLogs", { id: message.id }, (response) => {
      switch (response.status) {
        case 200:
          const logs = response.logs;
          const blob = new Blob([JSON.stringify(logs, null, 2)], {
            type: "application/json",
          });
          const url = window.URL.createObjectURL(blob);
          const link = document.createElement("a");
          link.href = url;
          link.download = message.logs ?? `logs-${message.id}.json`;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          window.URL.revokeObjectURL(url);
          break;
        case 400:
        case 500:
          toast("error", "Failed to get logs", translateError(response.error));
          break;
      }
    });
  }

  function handleReply(message: AdminMessage): void {
    openReplyPopup(message);
  }

  const messages = useMemo(() => {
    return data.messages.filter((message) => {
      if (displayingResolved) {
        return true;
      }
      return !message.resolved;
    });
  }, [data.messages, displayingResolved]);

  return (
    <div className="p-4">
      <div className="flex items-center justify-between">
        <h1 className="font-main text-3xl font-bold">Admin Page</h1>
        <Button
          label="Logout"
          onClick={() => {
            storage.removeItem("adminPassword");
            window.location.reload();
          }}
          theme="onSpace"
        />
      </div>
      <div className="mt-12 min-h-64 rounded-lg border-2 border-space-400 bg-space p-4">
        <h2 className="mb-4 font-main text-2xl font-bold">Statistics</h2>
        <AdminHourlyStatistics data={data} />
      </div>
      <div className="mt-12 min-h-64 rounded-lg border-2 border-space-400 bg-space p-4">
        <h2 className="mb-4 font-main text-2xl font-bold">Rooms</h2>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-2">
          {rooms.map((room) => (
            <AdminRoomCard key={room.id} room={room} />
          ))}
          {rooms.length === 0 && (
            <p className="text-sm text-gray-500">No rooms</p>
          )}
        </div>
      </div>
      <div className="mt-12 min-h-64 rounded-lg border-2 border-space-400 bg-space p-4">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-main text-2xl font-bold">
            Custom set submissions
          </h2>
          <Button
            onClick={() => setDisplayingHandled(!displayingHandled)}
            label={
              displayingHandled
                ? "Hide imported and declined sets"
                : "Show imported and declined sets"
            }
            theme="onSpace"
          />
        </div>
        <p className="mb-4 text-sm text-space-100 select-text">
          To import a set into the data repo:{" "}
          <code className="font-mono">
            bun run import:custom &lt;file&gt; --origin &lt;origin&gt; --data
            ../data
          </code>{" "}
          in the game folder (see CUSTOM_CARDS_PLAN.md §10).
        </p>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(500px,1fr))] gap-2">
          {submissions.map((submission) => (
            <AdminSubmissionCard
              key={submission.id}
              submission={submission}
              onStatusChange={(status) =>
                handleSubmissionStatus(submission, status)
              }
              onDownload={() => handleDownloadSubmission(submission)}
            />
          ))}
          {submissions.length === 0 && (
            <p className="text-sm text-gray-500">No submissions</p>
          )}
        </div>
      </div>
      <div className="mt-12 min-h-64 rounded-lg border-2 border-space-400 bg-space p-4">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-main text-2xl font-bold">Messages</h2>
          <Button
            onClick={() => setDisplayingResolved(!displayingResolved)}
            label={
              displayingResolved
                ? "Hide resolved messages"
                : "Show resolved messages"
            }
            theme="onSpace"
          />
        </div>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(500px,1fr))] gap-2">
          {messages.map((message) => (
            <AdminMessageCard
              key={message.id}
              message={message}
              onStatusToggle={() => handleStatusChange(message)}
              onDownloadLogs={() => handleDownloadLogs(message)}
              onReply={() => handleReply(message)}
            />
          ))}
          {messages.length === 0 && (
            <p className="text-sm text-gray-500">No messages</p>
          )}
        </div>
      </div>
    </div>
  );
};

export const AdminRoomCard = ({ room }: { room: AdminRoom }) => {
  return (
    <div className="flex flex-col gap-2 rounded-md border-2 border-space-300 bg-space-500/30 p-4 select-text">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">{room.id}</h2>
        <a
          href={`/?code=${room.id}`}
          title="Watch the game"
          target="_blank"
          rel="noopener noreferrer"
          className="cursor-pointer transition-transform duration-200 hover:scale-110">
          <Eye className="size-8" />
        </a>
      </div>
      <p className="text-sm">
        Created at: {new Date(room.createdAt).toLocaleString()}
      </p>
      <p className="text-sm">
        Last action: {new Date(room.lastAction).toLocaleString()}
      </p>
      <p className="text-sm">
        There are {room.users} user{room.users > 1 ? "s" : ""}
      </p>
      <p className="text-sm">
        {room.game === false
          ? "No game"
          : `Game is ongoing, ${room.game.round} round${room.game.round > 1 ? "s" : ""}, max soul: ${room.game.maxSoul}`}
      </p>
      <p className="text-sm">
        They have played {room.gameCount} game{room.gameCount > 1 ? "s" : ""}
      </p>
    </div>
  );
};

export const AdminMessageCard = ({
  message,
  onStatusToggle,
  onDownloadLogs,
  onReply,
}: {
  message: AdminMessage;
  onStatusToggle: () => void;
  onDownloadLogs: () => void;
  onReply: () => void;
}) => {
  return (
    <div className="flex flex-col gap-2 rounded-md border-2 border-space-300 bg-space-500/30 p-4 select-text">
      <div className="flex items-center justify-between">
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-bold">
            Message #{message.id} ({message.type})
          </h2>
          <p className="text-sm text-space-100">
            {new Date(message.createdAt).toLocaleString()}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {message.email && !message.reply && (
            <div
              onClick={onReply}
              title="Reply"
              className="cursor-pointer transition-transform duration-200 hover:scale-110">
              <Reply />
            </div>
          )}
          {message.logs && (
            <div
              onClick={onDownloadLogs}
              title="Download Logs"
              className="cursor-pointer transition-transform duration-200 hover:scale-110">
              <Download />
            </div>
          )}
          <div
            onClick={onStatusToggle}
            title={
              message.resolved ? "Mark as unresolved" : "Mark as resolved"
            }>
            <Checkbox
              checked={message.resolved}
              className="h-8 w-8 cursor-pointer transition-transform duration-200 hover:scale-110"
            />
          </div>
        </div>
      </div>

      <p>
        <span className="text-sm text-space-100">From:</span>{" "}
        <span className="font-bold">{message.email ?? "Anonymous"}</span>
      </p>
      <p className="border-t border-space-500 pt-6 font-mono text-sm leading-snug whitespace-pre-wrap">
        {message.description}
      </p>

      {message.reply && (
        <div className="mt-4 rounded-md bg-space-500/30 p-4">
          <p className="text-sm text-space-100">Reply:</p>
          <p className="mt-4 font-mono text-sm whitespace-pre-wrap">
            {message.reply}
          </p>
        </div>
      )}
    </div>
  );
};

const SUBMISSION_STATUSES: CustomSetSubmissionStatus[] = [
  "new",
  "reviewed",
  "imported",
  "declined",
];

export const AdminSubmissionCard = ({
  submission,
  onStatusChange,
  onDownload,
}: {
  submission: AdminCustomSetSubmission;
  onStatusChange: (status: CustomSetSubmissionStatus) => void;
  onDownload: () => void;
}) => {
  return (
    <div className="flex flex-col gap-2 rounded-md border-2 border-space-300 bg-space-500/30 p-4 select-text">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="text-lg font-bold break-words">
            #{submission.id} {submission.setName}{" "}
            <span className="font-mono text-sm font-normal text-space-100">
              ({submission.setId})
            </span>
          </h2>
          <p className="text-sm text-space-100">
            {new Date(submission.createdAt).toLocaleString()}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onDownload}
            title="Download the set"
            aria-label="Download the set"
            className="cursor-pointer transition-transform duration-200 hover:scale-110">
            <Download />
          </button>
          <select
            value={submission.status}
            onChange={(e) =>
              onStatusChange(e.target.value as CustomSetSubmissionStatus)
            }
            aria-label="Status"
            className="rounded-md border border-space-300 bg-space px-2 py-1 text-sm">
            {SUBMISSION_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
        </div>
      </div>
      <p className="text-sm">
        {submission.cardCount} card{submission.cardCount > 1 ? "s" : ""},{" "}
        {submission.languages.join(", ")},{" "}
        {(submission.bytes / 1024 / 1024).toFixed(1)} MB
        {submission.author ? `, by ${submission.author}` : ""}
      </p>
      <p>
        <span className="text-sm text-space-100">From:</span>{" "}
        <span className="font-bold">{submission.email ?? "Anonymous"}</span>
      </p>
      <p className="border-t border-space-500 pt-6 font-mono text-sm leading-snug whitespace-pre-wrap">
        {submission.message}
      </p>
    </div>
  );
};

export const AdminHourlyStatistics = ({ data }: { data: AdminResponse }) => {
  const maxGameCount = useMemo(
    () => Math.max(1, ...data.stats.hourly.map((stat) => stat.gameCount)),
    [data.stats.hourly],
  );

  return (
    <div className="flex flex-col gap-4">
      <h3 className="text-lg font-bold">
        Games during last 24 hours (total:
        {data.stats.hourly
          .map((s) => s.gameCount)
          .reduce((partialSum, a) => partialSum + a, 0)}
        ){" "}
      </h3>
      <div className="flex gap-1">
        {data.stats.hourly.map((stat) => {
          const heightPercent = (stat.gameCount / maxGameCount) * 100;
          const hour = new Date(stat.date).getHours();
          const label = new Date(stat.date).toLocaleTimeString(undefined, {
            hour: "numeric",
            minute: "2-digit",
          });

          return (
            <div
              key={stat.date}
              className="group flex min-w-0 flex-1 flex-col items-center gap-1"
              title={`${label}: ${stat.gameCount} game${stat.gameCount === 1 ? "" : "s"}`}>
              <div className="flex h-48 w-full flex-col justify-end border-b border-space-400">
                <span className="mb-1 text-center text-xs text-space-100">
                  {stat.gameCount > 0 ? stat.gameCount : ""}
                </span>
                <div
                  className="w-full rounded-t bg-space-200 transition-colors group-hover:bg-space-100"
                  style={{
                    height: `${heightPercent}%`,
                    minHeight: stat.gameCount > 0 ? "2px" : undefined,
                  }}
                />
              </div>
              <span className="text-[10px] text-space-100">{hour}h</span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
