/**
 * The card as players see it (CUSTOM_CARDS_PLAN.md §7): for each language of the game, the image, name and quote the
 * game shows, the set's own in that language, or its main language's when the set doesn't have it. Read-only, live.
 */
import {
  LANGUAGES,
  LANGUAGE_NAMES,
  imageKey,
  orderedLanguages,
  type Draft,
  type DraftCard,
} from "@/utils/cardMaker";
import { useId } from "react";
import { useLanguageContext } from "../contexts/language-context";
import { imageUrl } from "./image-urls";

export const CardPreview = ({
  draft,
  card,
}: {
  draft: Draft;
  card: DraftCard;
}) => {
  const { t, ts } = useLanguageContext();
  const ids = useId();
  const languages = orderedLanguages(draft.languages);
  const main = languages[0]!;

  return (
    <section className="flex flex-col gap-3" aria-labelledby={`${ids}-heading`}>
      <h3 id={`${ids}-heading`} className="text-sm text-taupe-300 uppercase">
        {t("cardMaker.preview.heading")}
      </h3>
      <p className="text-sm text-taupe-300">{t("cardMaker.preview.intro")}</p>
      <ul className="grid gap-3 sm:grid-cols-2">
        {LANGUAGES.map((player) => {
          // The set's language shown to this player, as the game picks it (customCardName).
          const shown = languages.includes(player) ? player : main;
          const image = draft.images[imageKey(card.id, shown)];
          const text = card.i18n[shown];
          return (
            <li key={player} className="flex gap-3 rounded-md bg-taupe-800 p-3">
              <div className="flex w-24 shrink-0 items-start justify-center">
                {image ? (
                  <img
                    src={imageUrl(image.blob)}
                    alt={t("cardMaker.preview.alt", {
                      language: ts(LANGUAGE_NAMES[player]),
                    })}
                    className="max-h-36 w-full rounded object-contain"
                  />
                ) : (
                  <span className="text-xs text-taupe-400">
                    {t("cardMaker.preview.noImage")}
                  </span>
                )}
              </div>
              <div className="flex min-w-0 flex-col gap-1">
                <span className="text-xs text-taupe-300 uppercase">
                  {ts(LANGUAGE_NAMES[player])}
                </span>
                <span className="font-semibold break-words">
                  {text?.name?.trim() ? (
                    text.name
                  ) : (
                    <span className="text-taupe-400">
                      {t("cardMaker.preview.noName")}
                    </span>
                  )}
                </span>
                {text?.quote?.trim() && (
                  <span className="text-sm break-words text-taupe-200 italic">
                    {text.quote}
                  </span>
                )}
                {shown !== player && (
                  <span className="text-xs text-amber-300">
                    {t("cardMaker.preview.fallback", {
                      language: ts(LANGUAGE_NAMES[player]),
                      main: ts(LANGUAGE_NAMES[main]),
                    })}
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
};
