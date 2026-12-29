/**
 * Custom set requests that identify this socket to the server: a room's host uploading a set, an admin downloading a
 * submitted one. Apart from utils/customCards.ts, so that showing custom cards (and translating) needs no socket.
 */
import { BASE_URL, SERVER_API_KEY } from "astro:env/client";
import type { SerializedTranslation } from "@/shared/api";
import { customSetPaths, type CustomSetUploadResponse } from "@/shared/customCards";
import type { TranslationKeys } from "translations";
import { socket } from "./socket";

/** The server could not be reached: said as the server says why a request failed. */
const UNREACHABLE: SerializedTranslation = { key: "customSets.requests.serverUnreachable" satisfies TranslationKeys };

/** Downloads a submitted set (admins only: the server checks this socket is logged in as admin). */
export async function downloadCustomSetSubmission(id: number): Promise<Blob | SerializedTranslation> {
  try {
    const response = await fetch(BASE_URL + customSetPaths.submission(id), { headers: { "x-socket-id": socket.id ?? "" } });
    if (!response.ok)
      return response.status === 403
        ? { key: "customSets.requests.adminLoginAgain" satisfies TranslationKeys }
        : { key: "customSets.requests.serverAnswered" satisfies TranslationKeys, interpolates: { status: response.status } };
    return await response.blob();
  } catch {
    return UNREACHABLE;
  }
}

/** What an upload answers: the server's response, or why the server could not be reached. */
export type CustomSetUploadResult = CustomSetUploadResponse | { status: 503; error: SerializedTranslation; issues?: undefined };

/** Uploads a .fscards file to the room (host only). */
export async function uploadCustomSet(roomId: string, file: File): Promise<CustomSetUploadResult> {
  try {
    const response = await fetch(BASE_URL + customSetPaths.upload(roomId), {
      method: "POST",
      body: file,
      headers: { "Content-Type": "application/octet-stream", "x-api-key": SERVER_API_KEY, "x-socket-id": socket.id ?? "" },
    });
    return (await response.json()) as CustomSetUploadResponse;
  } catch {
    return { status: 503, error: UNREACHABLE };
  }
}
