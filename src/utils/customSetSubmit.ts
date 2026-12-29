/**
 * Sends a custom set to be added to the official game (CUSTOM_CARDS_PLAN.md §10): the admins review it, then import it.
 * Apart from utils/customCards.ts, which brings the game's socket: the card maker is a page of its own.
 */
import { BASE_URL, SERVER_API_KEY } from "astro:env/client";
import type { SerializedTranslation } from "@/shared/api";
import {
  customSetPaths,
  type CustomSetSubmitResponse,
} from "@/shared/customCards";

/** The server's response, or the page's own error when the server can't be reached (said in the page's language). */
export type CustomSetSubmitResult =
  | CustomSetSubmitResponse
  | { status: 503; error: SerializedTranslation; issues?: undefined };

export async function submitCustomSet(
  file: Blob,
  fields: { message: string; email: string },
): Promise<CustomSetSubmitResult> {
  const body = new FormData();
  body.append("file", file, "set.fscards");
  body.append("message", fields.message);
  body.append("email", fields.email);
  // The submit dialog can't send without its box ticked.
  body.append("consent", "yes");
  try {
    const response = await fetch(BASE_URL + customSetPaths.submit, {
      method: "POST",
      body,
      headers: { "x-api-key": SERVER_API_KEY },
    });
    return (await response.json()) as CustomSetSubmitResponse;
  } catch {
    return { status: 503, error: { key: "cardMaker.submit.unreachable" } };
  }
}
