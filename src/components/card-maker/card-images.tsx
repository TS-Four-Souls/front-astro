/**
 * A card's images and boxes (CUSTOM_CARDS_PLAN.md §5, steps 4 and 5): for each language of the set, the finished card
 * image, checked before it is kept, and its boxes placed with the box editor.
 */
import { CUSTOM_CARD_LIMITS, type CustomLanguage } from "@/shared/customCards";
import {
  LANGUAGE_NAMES,
  imageKey,
  issuesAt,
  orderedLanguages,
  orientationOf,
  placedBoxes,
  slotBoxes,
  withSlotBoxes,
  type CardLayout,
  type Draft,
  type DraftCard,
  type DraftImage,
  type DraftIssue,
} from "@/utils/cardMaker";
import { checkImageFile } from "@/utils/cardMakerDraft";
import { cn } from "@/utils/cn";
import { useId, useRef, useState, type KeyboardEvent } from "react";
import { BoxEditor } from "./box-editor";
import { IssueList, SmallButton, describedBy } from "./fields";
import { imageUrl } from "./image-urls";

const L = CUSTOM_CARD_LIMITS.image;

export const CardImages = ({
  draft,
  card,
  layout,
  issues,
  onImage,
  onChange,
}: {
  draft: Draft;
  card: DraftCard;
  layout: CardLayout;
  /** The card's problems. */
  issues: readonly DraftIssue[];
  /** Keeps an image for the card in a language, or takes it away. */
  onImage: (lang: CustomLanguage, image: DraftImage | undefined) => void;
  onChange: (update: (card: DraftCard) => DraftCard) => void;
}) => {
  const languages = orderedLanguages(draft.languages);
  const main = languages[0]!;
  const [chosen, setChosen] = useState<CustomLanguage>(main);
  const lang = languages.includes(chosen) ? chosen : main;
  const ids = useId();
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  const onTabKey = (event: KeyboardEvent, index: number) => {
    const step =
      event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    const to =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? languages.length - 1
          : step
            ? (index + step + languages.length) % languages.length
            : -1;
    if (to < 0) return;
    event.preventDefault();
    setChosen(languages[to]!);
    tabs.current[to]?.focus();
  };

  return (
    <section className="flex flex-col gap-3" aria-labelledby={`${ids}-heading`}>
      <h3 id={`${ids}-heading`} className="text-sm text-taupe-300 uppercase">
        Images and boxes
      </h3>
      <p className="text-sm text-taupe-300">
        One finished card image per language: the card maker never draws the
        card. On each image, place a box over every ability (one per result of a
        roll, one per option of "choose one"), then one over every number in the
        abilities, in reading order. The game highlights them and writes changed
        numbers over them.
      </p>
      {languages.length > 1 && (
        <div
          role="tablist"
          aria-label="Language of the image"
          className="flex flex-wrap gap-2">
          {languages.map((l, i) => {
            const count = issues.filter(
              (issue) =>
                /^(images|boxes|numberBoxes)\./.test(issue.path) &&
                issue.path.endsWith(`.${l}`),
            ).length;
            return (
              <button
                key={l}
                ref={(el) => {
                  tabs.current[i] = el;
                }}
                type="button"
                role="tab"
                id={`${ids}-tab-${l}`}
                aria-selected={l === lang}
                aria-controls={`${ids}-panel`}
                tabIndex={l === lang ? 0 : -1}
                onClick={() => setChosen(l)}
                onKeyDown={(e) => onTabKey(e, i)}
                className={cn(
                  "cursor-pointer rounded-md px-3 py-1.5 text-sm transition-colors",
                  l === lang
                    ? "bg-taupe-200 text-taupe-900"
                    : "bg-taupe-700 hover:bg-taupe-600",
                )}>
                {LANGUAGE_NAMES[l]}
                {count > 0 && (
                  <span
                    className={cn(
                      "ml-2 rounded-full px-1.5 text-xs",
                      l === lang ? "bg-red-800 text-white" : "bg-red-900/70",
                    )}>
                    {count}
                    <span className="sr-only">
                      {" "}
                      problem{count === 1 ? "" : "s"}
                    </span>
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
      <div
        id={`${ids}-panel`}
        {...(languages.length > 1
          ? { role: "tabpanel", "aria-labelledby": `${ids}-tab-${lang}` }
          : {})}
        className="flex flex-col gap-4">
        <LanguageImage
          key={`${card.uid}-${lang}`}
          card={card}
          lang={lang}
          main={main}
          image={draft.images[imageKey(card.id, lang)]}
          layout={layout}
          issues={issues}
          onImage={(image) => onImage(lang, image)}
          onChange={onChange}
        />
      </div>
    </section>
  );
};

const LanguageImage = ({
  card,
  lang,
  main,
  image,
  layout,
  issues,
  onImage,
  onChange,
}: {
  card: DraftCard;
  lang: CustomLanguage;
  /** The set's main language: boxes can be copied from it. */
  main: CustomLanguage;
  image: DraftImage | undefined;
  layout: CardLayout;
  issues: readonly DraftIssue[];
  onImage: (image: DraftImage | undefined) => void;
  onChange: (update: (card: DraftCard) => DraftCard) => void;
}) => {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [checking, setChecking] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const name = LANGUAGE_NAMES[lang];
  const orientation = orientationOf(card);
  const imageIssues = issuesAt(issues, `images.${lang}`);
  const boxIssues = [
    ...issuesAt(issues, `boxes.${lang}`),
    ...issuesAt(issues, `numberBoxes.${lang}`),
  ];
  const placed = placedBoxes(card, lang, layout);
  // Boxes can be copied from the set's main language.
  const fromMain = lang === main ? undefined : slotBoxes(card, main, layout);
  const shape = orientation === "portrait" ? "962×1312" : "1312×962";

  async function onFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setChecking(true);
    setRefused(null);
    const checked = await checkImageFile(file, orientation);
    setChecking(false);
    if (checked.success) onImage(checked.image);
    else setRefused(`${file.name}: ${checked.error}`);
  }

  return (
    <>
      <div className="flex flex-wrap items-start gap-4">
        {image && (
          <img
            src={imageUrl(image.blob)}
            alt={`The ${name} image of the card`}
            className={cn(
              "rounded-md border border-taupe-600 object-contain",
              orientation === "portrait" ? "h-40" : "w-40",
            )}
          />
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <label htmlFor={`${id}-file`} className="text-xs text-taupe-300">
            {name} image
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={input}
              id={`${id}-file`}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              aria-describedby={describedBy(
                `${id}-hint`,
                refused !== null && `${id}-refused`,
                imageIssues.length > 0 && `${id}-issues`,
              )}
              aria-invalid={
                refused !== null || imageIssues.length > 0 || undefined
              }
              onChange={onFile}
              className="max-w-full text-sm file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-taupe-700 file:px-3 file:py-1.5 file:text-white hover:file:bg-taupe-600"
            />
            {image && (
              <SmallButton
                onClick={() => onImage(undefined)}
                aria-label={`Remove the ${name} image`}>
                Remove
              </SmallButton>
            )}
          </div>
          <p id={`${id}-hint`} className="text-xs text-taupe-400">
            PNG, JPEG or WebP, {L.maxBytes / 1024 / 1024} MB at most,{" "}
            {L.minWidth} to {L.maxWidth} px wide, the shape of an official{" "}
            {orientation} card ({shape}).
            {image &&
              image.width > 0 &&
              ` This one: ${image.width}×${image.height}, ${(image.blob.size / 1024).toFixed(0)} KB.`}
          </p>
          {checking && (
            <p className="text-sm text-taupe-200">Checking the image…</p>
          )}
          {refused !== null && (
            <p
              id={`${id}-refused`}
              role="alert"
              className="text-sm text-red-300">
              Not kept. {refused}
            </p>
          )}
          <IssueList id={`${id}-issues`} issues={imageIssues} />
        </div>
      </div>

      {image ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-taupe-200">
            {placed.regions} of {placed.regionTotal} ability box
            {placed.regionTotal === 1 ? "" : "es"} and {placed.numbers} of{" "}
            {placed.numberTotal} number box
            {placed.numberTotal === 1 ? "" : "es"} placed.
          </p>
          {layout.slots.length === 0 && (
            <p className="text-sm text-taupe-300">
              The card has no ability: it needs no box.
            </p>
          )}
          <BoxEditor
            imageUrl={imageUrl(image.blob)}
            orientation={orientation}
            slots={layout.slots}
            boxes={slotBoxes(card, lang, layout)}
            onChange={(boxes) =>
              onChange((c) => withSlotBoxes(c, lang, layout, boxes))
            }
            copyFrom={
              fromMain?.some(Boolean)
                ? { label: LANGUAGE_NAMES[main], boxes: fromMain }
                : undefined
            }
          />
          <IssueList issues={boxIssues} />
        </div>
      ) : (
        layout.slots.length > 0 && (
          <p className="text-sm text-taupe-300">
            Add the {name} image to place its {layout.slots.length} box
            {layout.slots.length === 1 ? "" : "es"}.
          </p>
        )
      )}
    </>
  );
};
