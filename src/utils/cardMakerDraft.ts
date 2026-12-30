/**
 * The card maker's draft in the browser (CUSTOM_CARDS_PLAN.md §5): kept in IndexedDB, so that the set survives a reload
 * and the lobby can upload it (same origin), and turned into a `.fscards` file.
 *
 * Database "fos-card-maker": the store "drafts" holds the draft without its images under "current", the store "images"
 * holds each image (Blob and size) by `imageKey(cardId, lang)`. A save writes only the images that changed.
 */
import {
  CustomSetArchiveError,
  imageExtension,
  readCustomSetArchive,
  writeCustomSetArchive,
  type ArchiveImage,
} from "@/shared/customSetArchive";
import {
  CUSTOM_SET_FILE_EXTENSION,
  validateCustomSetManifest,
  type CustomSetManifest,
} from "@/shared/customCards";
import type { SerializedTranslation } from "@/shared/api";
import {
  IMAGE_MIME,
  imageFileSizeProblem,
  imageKey,
  imageSizeProblem,
  isAnimatedImage,
  isDraft,
  languageImageProblem,
  messageKey,
  orderedLanguages,
  orientationOf,
  tr,
  validateDraft,
  type Draft,
  type DraftImage,
  type DraftIssue,
} from "./cardMaker";

const DB_NAME = "fos-card-maker";
const DB_VERSION = 1;
const DRAFTS = "drafts";
const IMAGES = "images";
const CURRENT = "current";

/** The storage failed: `reason` is shown to the author, translated (ours) or as the browser said it. */
export class DraftStorageError extends Error {
  constructor(readonly reason: string | SerializedTranslation) {
    super(typeof reason === "string" ? reason : reason.key);
  }
}

/** IndexedDB can't be used: none in this browser, or the site's storage is blocked (some private modes). */
export class DraftStorageUnavailable extends DraftStorageError {}

let database: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === "undefined")
      return reject(
        new DraftStorageUnavailable(tr("cardMaker.storage.noIndexedDb")),
      );
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (error) {
      return reject(new DraftStorageUnavailable(String(error)));
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(DRAFTS)) db.createObjectStore(DRAFTS);
      if (!db.objectStoreNames.contains(IMAGES)) db.createObjectStore(IMAGES);
    };
    request.onsuccess = () => {
      const db = request.result;
      // Another tab with a newer version: let it upgrade, and open again next time.
      db.onversionchange = () => {
        db.close();
        database = null;
      };
      resolve(db);
    };
    request.onerror = () =>
      reject(
        new DraftStorageUnavailable(
          request.error?.message ?? tr("cardMaker.storage.cantOpen"),
        ),
      );
    request.onblocked = () =>
      reject(new DraftStorageUnavailable(tr("cardMaker.storage.blocked")));
  }).catch((error: unknown) => {
    database = null;
    throw error;
  });
  return database;
}

const result = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const done = (transaction: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () =>
      reject(
        transaction.error ??
          new DraftStorageError(tr("cardMaker.storage.saveCancelled")),
      );
  });

/** The image Blobs as they are in the database: a save writes only the others. */
let stored = new Map<string, Blob>();

/** The saved draft, or null if there is none. Throws DraftStorageUnavailable if IndexedDB can't be used. */
export async function loadDraft(): Promise<Draft | null> {
  const db = await openDatabase();
  const transaction = db.transaction([DRAFTS, IMAGES], "readonly");
  const images = transaction.objectStore(IMAGES);
  const [saved, keys, values] = await Promise.all([
    result(transaction.objectStore(DRAFTS).get(CURRENT)),
    result(images.getAllKeys()),
    result(images.getAll()),
  ]);
  const draft = {
    ...(saved as object),
    images: {} as Record<string, DraftImage>,
  };
  stored = new Map();
  keys.forEach((key, i) => {
    const image = values[i] as DraftImage | undefined;
    if (typeof key !== "string" || !(image?.blob instanceof Blob)) return;
    draft.images[key] = image;
    stored.set(key, image.blob);
  });
  if (saved === undefined) return null;
  if (!isDraft(draft)) {
    console.warn(
      "[Card maker] The saved draft has an unknown shape: it is not opened.",
    );
    return null;
  }
  return draft;
}

/* Other tabs */

/** This tab, in the messages that say a tab saved the draft. */
const TAB = Math.random().toString(36).slice(2);
let channel: BroadcastChannel | null | undefined;
const tabs = (): BroadcastChannel | null =>
  (channel ??=
    typeof BroadcastChannel === "undefined"
      ? null
      : new BroadcastChannel(DB_NAME));

/** Calls `listener` each time another tab of the card maker saves or clears the draft. Returns what stops it. */
export function onDraftChangedElsewhere(listener: () => void): () => void {
  const c = tabs();
  if (c === null) return () => {};
  const onMessage = (event: MessageEvent) => {
    if ((event.data as { savedBy?: string } | null)?.savedBy !== TAB)
      listener();
  };
  c.addEventListener("message", onMessage);
  return () => c.removeEventListener("message", onMessage);
}

const announce = () => tabs()?.postMessage({ savedBy: TAB });

let queue: Promise<unknown> = Promise.resolve();

/** Saves the draft (one save at a time, in order). Throws DraftStorageUnavailable, or the browser's error (no room left). */
export function saveDraft(draft: Draft): Promise<void> {
  const save = queue.then(() => write(draft));
  queue = save.catch(() => {});
  return save;
}

async function write(draft: Draft): Promise<void> {
  const db = await openDatabase();
  const transaction = db.transaction([DRAFTS, IMAGES], "readwrite");
  const finished = done(transaction);
  const { images, ...rest } = draft;
  transaction
    .objectStore(DRAFTS)
    .put({ ...rest, savedAt: Date.now() }, CURRENT);
  const store = transaction.objectStore(IMAGES);
  // What is there now (another tab may have written): delete what the draft no longer has, write what changed.
  const keys = new Set(
    (await result(store.getAllKeys())).filter(
      (k): k is string => typeof k === "string",
    ),
  );
  for (const key of keys) if (!(key in images)) store.delete(key);
  for (const [key, image] of Object.entries(images))
    if (!keys.has(key) || stored.get(key) !== image.blob) store.put(image, key);
  await finished;
  stored = new Map(
    Object.entries(images).map(([key, image]) => [key, image.blob]),
  );
  announce();
}

/** Deletes the saved draft and its images (after the saves already asked for). */
export function clearDraft(): Promise<void> {
  const clear = queue.then(erase);
  queue = clear.catch(() => {});
  return clear;
}

async function erase(): Promise<void> {
  const db = await openDatabase();
  const transaction = db.transaction([DRAFTS, IMAGES], "readwrite");
  const finished = done(transaction);
  transaction.objectStore(DRAFTS).clear();
  transaction.objectStore(IMAGES).clear();
  await finished;
  stored = new Map();
  announce();
}

/* Images */

/** An image's width and height, or undefined if the browser can't read it. */
export async function measureImage(
  blob: Blob,
): Promise<{ width: number; height: number } | undefined> {
  if (typeof createImageBitmap !== "function") return undefined;
  try {
    const bitmap = await createImageBitmap(blob);
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return size;
  } catch {
    return undefined;
  }
}

/** What is wrong with an image's bytes: its real format, its size, an animation. */
export function imageBytesProblem(
  bytes: Uint8Array,
): SerializedTranslation | undefined {
  if (imageExtension(bytes) === undefined)
    return tr("cardMaker.images.badFormat");
  if (isAnimatedImage(bytes)) return tr("cardMaker.images.animated");
  return imageFileSizeProblem(bytes.byteLength);
}

/**
 * Checks an image file before the card keeps it, as the server will (customSetImages.ts): a PNG, JPEG or WebP image by
 * its bytes, 3 MB at most, its width and shape those of a card of this orientation.
 */
export async function checkImageFile(
  file: Blob,
  orientation: "portrait" | "landscape",
): Promise<
  | { success: true; image: DraftImage }
  | { success: false; error: SerializedTranslation }
> {
  const tooBig = imageFileSizeProblem(file.size);
  if (tooBig) return { success: false, error: tooBig };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const problem = imageBytesProblem(bytes);
  if (problem) return { success: false, error: problem };
  const size = await measureImage(file);
  if (size === undefined)
    return { success: false, error: tr("cardMaker.images.unreadable") };
  const shape = imageSizeProblem(size.width, size.height, orientation);
  if (shape) return { success: false, error: shape };
  // Its type is its real format, whatever the file was called.
  const blob = new Blob([bytes], { type: IMAGE_MIME[imageExtension(bytes)!] });
  return { success: true, image: { blob, ...size } };
}

/** A `.fscards` image as the draft keeps it: a Blob of its format, with its size (0 when it can't be read). */
export async function archiveImageToDraft(
  bytes: Uint8Array,
): Promise<DraftImage> {
  const extension = imageExtension(bytes);
  const blob = new Blob(
    [bytes as Uint8Array<ArrayBuffer>],
    extension ? { type: IMAGE_MIME[extension] } : {},
  );
  const size = extension ? await measureImage(blob) : undefined;
  return { blob, width: size?.width ?? 0, height: size?.height ?? 0 };
}

/* The archive */

export type DraftArchiveResult =
  | { success: true; file: File; manifest: CustomSetManifest }
  | { success: false; issues: DraftIssue[] };

/**
 * The `.fscards` file of the draft, or every problem that stops it: the server's checks on the manifest, an image or a
 * box missing, an ability the catalogue doesn't read, an image the server would refuse. The written file is read back
 * as the server reads uploads. The server also dry-runs every card in the engine, which can't be done here.
 */
export async function draftToArchive(
  draft: Draft,
): Promise<DraftArchiveResult> {
  const { manifest, issues } = validateDraft(draft);
  const problems: DraftIssue[] = issues.map(
    ({ cardId, path, message }) => ({
      ...(cardId === undefined ? {} : { cardId }),
      path,
      message,
    }),
  );
  const images: ArchiveImage[] = [];
  for (const card of draft.cards)
    for (const lang of orderedLanguages(draft.languages)) {
      const image = draft.images[imageKey(card.id, lang)];
      if (image === undefined) continue; // A problem already.
      const bytes = new Uint8Array(await image.blob.arrayBuffer());
      const problem =
        imageBytesProblem(bytes) ??
        imageSizeProblem(image.width, image.height, orientationOf(card));
      if (!problem) {
        images.push({ cardId: card.id, lang, bytes });
        continue;
      }
      // Said once: validateDraft may have said it already.
      const message = languageImageProblem(lang, problem);
      if (
        !problems.some(
          (p) =>
            p.cardId === card.id &&
            messageKey(p.message) === messageKey(message),
        )
      )
        problems.push({ cardId: card.id, path: `images.${lang}`, message });
    }
  if (problems.length > 0) return { success: false, issues: problems };

  const validated = validateCustomSetManifest(manifest);
  if (!validated.success) return { success: false, issues: validated.issues };
  let archive: Uint8Array;
  try {
    archive = writeCustomSetArchive(validated.manifest, images);
  } catch (error) {
    return {
      success: false,
      issues: [
        {
          path: "archive",
          message:
            error instanceof CustomSetArchiveError
              ? error.issue
              : error instanceof Error
                ? error.message
                : String(error),
        },
      ],
    };
  }
  const check = readCustomSetArchive(archive);
  if (!check.success) return { success: false, issues: check.issues };
  const file = new File(
    [archive as Uint8Array<ArrayBuffer>],
    `${validated.manifest.id}${CUSTOM_SET_FILE_EXTENSION}`,
    {
      type: "application/octet-stream",
    },
  );
  return { success: true, file, manifest: validated.manifest };
}
