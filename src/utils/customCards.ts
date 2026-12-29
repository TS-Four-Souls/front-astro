/**
 * Custom cards of the current room, on the client (CUSTOM_CARDS_PLAN.md §7, §8).
 *
 * Room updates carry only a summary of each custom set; the catalogue (names, boxes, …) is fetched once per
 * set and hash from the game server, which also serves the images. Components re-render through
 * `useCustomCardsVersion` when catalogues arrive.
 */
import { BASE_URL, SERVER_API_KEY } from "astro:env/client";
import { useSyncExternalStore } from "react";
import {
  customDisplayLanguage,
  customSetPaths,
  parseCustomCardSlug,
  type CustomCatalogueCard,
  type CustomSetCatalogue,
  type CustomSetSummary,
  type CustomSetUploadResponse,
} from "@/shared/customCards";
import { socket } from "./socket";

export interface LoadedCustomSet {
  roomId: string;
  summary: CustomSetSummary;
  catalogue?: CustomSetCatalogue;
  cards: Map<string, CustomCatalogueCard>;
}

let currentRoomId: string | null = null;
let sets: LoadedCustomSet[] = [];
let version = 0;
const listeners = new Set<() => void>();

function notify(): void {
  version++;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Re-renders the component whenever custom sets or their catalogues change. */
export function useCustomCardsVersion(): number {
  return useSyncExternalStore(subscribe, () => version, () => version);
}

/** Custom sets of the current room, in upload order. */
export function useCustomSets(): LoadedCustomSet[] {
  useCustomCardsVersion();
  return sets;
}

async function fetchCatalogue(set: LoadedCustomSet): Promise<void> {
  const { roomId, summary } = set;
  try {
    const response = await fetch(BASE_URL + customSetPaths.catalogue(roomId, summary.id, summary.hash));
    if (!response.ok) return;
    const catalogue = (await response.json()) as CustomSetCatalogue;
    // The room may have changed meanwhile.
    if (!sets.includes(set)) return;
    set.catalogue = catalogue;
    set.cards = new Map(catalogue.cards.map((card) => [card.slug, card]));
    notify();
  } catch (error) {
    console.error("[Custom cards] Could not load a catalogue", error);
  }
}

/** Called with every room update. */
export function syncCustomSets(room: { id: string; customSets?: CustomSetSummary[] } | null): void {
  const summaries = room?.customSets ?? [];
  const roomId = room?.id ?? null;
  let changed = roomId !== currentRoomId;
  currentRoomId = roomId;

  const next: LoadedCustomSet[] = [];
  for (const summary of summaries) {
    const existing = sets.find((s) => s.roomId === roomId && s.summary.id === summary.id && s.summary.hash === summary.hash);
    if (existing) {
      // Both flags change how its cards are shown (turned off; drawn as text, without images).
      if (existing.summary.enabled !== summary.enabled || existing.summary.withoutImages !== summary.withoutImages) changed = true;
      existing.summary = summary;
      next.push(existing);
    } else {
      const set: LoadedCustomSet = { roomId: roomId!, summary, cards: new Map() };
      next.push(set);
      changed = true;
      void fetchCatalogue(set);
    }
  }
  if (next.length !== sets.length) changed = true;
  sets = next;
  if (changed) notify();
}

function findCard(slug: string): { set: LoadedCustomSet; card: CustomCatalogueCard; cardId: string } | undefined {
  const parsed = parseCustomCardSlug(slug);
  if (parsed === null) return undefined;
  const set = sets.find((s) => s.summary.id === parsed.setId);
  const card = set?.cards.get(slug);
  return set && card ? { set, card, cardId: parsed.cardId } : undefined;
}

/** A custom card's text for the deck window's search and filters, as official cards have theirs. */
export function customCardSearchText(slug: string): string | undefined {
  return findCard(slug)?.card.search;
}

/** Name of a custom card in the viewer's language, or in English. Undefined if it isn't a loaded custom card. */
export function customCardName(slug: string, language: string): string | undefined {
  const found = findCard(slug);
  if (!found) return undefined;
  const shown = customDisplayLanguage(found.set.summary.languages, language);
  return found.card.i18n[shown]?.name ?? found.card.i18n.en?.name;
}

/**
 * Image URL of a custom card, or undefined if the slug isn't a custom card of this room, or its set has no images.
 * Unlike official images, it comes from the game server, and only in widths the server produced.
 */
export function customCardImageUrl(slug: string, width: number, language: string): string | undefined {
  const parsed = parseCustomCardSlug(slug);
  if (parsed === null || currentRoomId === null) return undefined;
  const set = sets.find((s) => s.summary.id === parsed.setId);
  if (!set || set.summary.withoutImages) return undefined;
  const shown = customDisplayLanguage(set.summary.languages, language);
  return BASE_URL + customSetPaths.image(set.roomId, set.summary.id, set.summary.hash, parsed.cardId, width, shown);
}

/** What a card without image is shown with: its catalogue entry once fetched, and its set if the room has it. */
export interface CustomCardWithoutImage {
  cardId: string;
  set?: LoadedCustomSet;
  card?: CustomCatalogueCard;
}

/**
 * A custom card that has no image to show, or undefined for any other card (official, or custom with images).
 * Its set was added from a save without its images (CUSTOM_CARDS_PLAN.md §2.4), or isn't known yet (the room update
 * may come after the game state): either way, no image URL exists for it, and it is shown as text.
 */
export function customCardWithoutImage(slug: string): CustomCardWithoutImage | undefined {
  const parsed = parseCustomCardSlug(slug);
  if (parsed === null) return undefined;
  const set = sets.find((s) => s.summary.id === parsed.setId);
  if (set && !set.summary.withoutImages) return undefined;
  return { cardId: parsed.cardId, set, card: set?.cards.get(slug) };
}

/** Boxes of every loaded custom card, keyed by slug, in the same language as the image shown. */
export function customBoxes(language: string, kind: "boxes" | "numberBoxes"): Record<string, unknown[]> {
  const result: Record<string, unknown[]> = {};
  for (const set of sets) {
    const shown = customDisplayLanguage(set.summary.languages, language);
    for (const card of set.cards.values()) {
      const value = card[kind]?.[shown];
      if (value) result[card.slug] = value;
    }
  }
  return result;
}

/** Downloads a submitted set (admins only: the server checks this socket is logged in as admin). */
export async function downloadCustomSetSubmission(id: number): Promise<Blob | string> {
  try {
    const response = await fetch(BASE_URL + customSetPaths.submission(id), { headers: { "x-socket-id": socket.id ?? "" } });
    if (!response.ok) return response.status === 403 ? "Log in as admin again." : `The server answered ${response.status}.`;
    return await response.blob();
  } catch {
    return "The server could not be reached.";
  }
}

/** Uploads a .fscards file to the room (host only). */
export async function uploadCustomSet(roomId: string, file: File): Promise<CustomSetUploadResponse> {
  try {
    const response = await fetch(BASE_URL + customSetPaths.upload(roomId), {
      method: "POST",
      body: file,
      headers: { "Content-Type": "application/octet-stream", "x-api-key": SERVER_API_KEY, "x-socket-id": socket.id ?? "" },
    });
    return (await response.json()) as CustomSetUploadResponse;
  } catch {
    return { status: 503, error: "The server could not be reached." };
  }
}
