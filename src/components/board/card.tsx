import { useEffect, useState } from "react";
import { cn } from "../../utils/cn";
import { DEFAULT_LANGUAGE } from "../../utils/translate";
import type {
  EffectTextNumber,
  SerializedCounter,
  TemporaryEffect,
  VisualEffectBox,
} from "@/shared/api";
import { TemporaryEffectCard } from "./temporary-effect-card";
import { SELF_BASE_URL } from "astro:env/client";
import { customDisplayLanguage, isCustomSlug } from "@/shared/customCards";
import {
  customCardImageUrl,
  customCardName,
  customCardWithoutImage,
  useCustomCardsVersion,
} from "@/utils/customCards";

/**
 * Front image of a card: official images come with the site, custom ones from the game server.
 * Undefined for a custom card without image (a set from a save, or not known yet): it is shown as text.
 */
function frontImageUrl(
  slug: string,
  width: number,
  language: string,
): string | undefined {
  if (isCustomSlug(slug)) return customCardImageUrl(slug, width, language);
  return `${SELF_BASE_URL}/images/front/${slug}_${width}_${language}.webp`;
}
import { PileIndicator } from "@/icons/pile-indicator";
import { SelectionIndexIndicator } from "./selection-index-indicator";
import { useLanguageContext } from "../contexts/language-context";
import { useBoardScale } from "./contexts/board-scale-context";
import type { LANGUAGE_CODE } from "@/utils/translate";
import type { RevealProps } from "./use-reveal-gesture";

export enum CardType {
  BonusSoul = "bsoul",
  CharacterCard = "character",
  EternalCard = "eternal",
  LootCard = "loot",
  MonsterCard = "monster",
  TreasureCard = "treasure",
  RoomCard = "room",
}

type Orientation = "portrait" | "landscape";

interface CardProps {
  card?: { slug: string; parent?: string } | CardType;
  style?: React.CSSProperties;
  containerClassName?: string;
  containerStyle?: React.CSSProperties;
  className?: string;
  brightness?: number;
  hotkey?: string;
  globalId?: number;
  selectionIndex?: number;
  effects?: TemporaryEffect[];
  visualEffectBox?: {
    startIndex: number;
    endIndex: number;
  };
  effectTextNumbers?: EffectTextNumber[];
  onPileDetailsClick?: () => void;
  onClick?: () => void;
  disabled?: boolean;
  size?: number;
  orientation?: Orientation;
  imageLanguage?: LANGUAGE_CODE;
  stats?: {
    healthPoints: number;
    attackPoints: number;
    evasionPoints?: number | undefined;
  };
  counters?: SerializedCounter[];
  revealProps?: RevealProps;
  icon?: boolean;
}

const CARD_RADIUS = 5;

const getOrientationParameters = (
  orientation: Orientation,
  icon?: boolean,
): { aspectRatio: number; borderRadius: string } => {
  if (icon) {
    return { aspectRatio: 1, borderRadius: "20%" };
  }

  const aspectRatio = orientation === "portrait" ? 750 / 1024 : 1024 / 750;

  const rx =
    orientation === "portrait"
      ? `${CARD_RADIUS}%`
      : `${(CARD_RADIUS * 750) / 1024}%`;

  const ry =
    orientation === "portrait"
      ? `${(CARD_RADIUS * 750) / 1024}%`
      : `${CARD_RADIUS}%`;
  const borderRadius = `${rx} ${rx} ${rx} ${rx} / ${ry} ${ry} ${ry} ${ry}`;

  return { aspectRatio, borderRadius };
};

const plusLeftPosition: Record<Orientation, Record<number, number>> = {
  portrait: {
    0: 0,
    1: 55.5,
    2: 56.5,
    3: 56.5,
    4: 56.0,
    5: 57.0,
    6: 0,
  },
  landscape: {
    0: 0,
    1: 54,
    2: 54.5,
    3: 54.5,
    4: 54,
    5: 55,
    6: 0,
  },
};

export const Card = ({
  card,
  containerStyle,
  style,
  containerClassName,
  className,
  brightness = 1,
  onClick,
  hotkey,
  selectionIndex,
  onPileDetailsClick,
  visualEffectBox,
  disabled,
  stats,
  size = 160,
  orientation = "portrait",
  imageLanguage,
  effects,
  effectTextNumbers,
  counters,
  globalId = 0,
  revealProps,
  icon = false,
}: CardProps) => {
  const boardScale = useBoardScale();
  // Custom images and cards without image depend on the room's custom sets.
  useCustomCardsVersion();
  size = icon ? 1 : orientation === "portrait" ? size : size * (750 / 1024);

  const { aspectRatio, borderRadius } = getOrientationParameters(
    orientation,
    icon,
  );

  if (!card) {
    return (
      <div
        className={cn(
          "rounded-md bg-taupe-600/50 shadow-sm inset-shadow-sm shadow-taupe-700 inset-shadow-taupe-700",
          onClick && (disabled ? "cursor-not-allowed" : "cursor-pointer"),
          className,
        )}
        style={{
          ...style,
          height: size + "em",
          borderRadius,
          aspectRatio,
        }}
        onClick={onClick}
      />
    );
  }

  const statsSize = orientation === "portrait" ? size * 0.09 : size * 0.12;

  const sizes = `${size * aspectRatio * boardScale}em`;

  // A custom card without image is drawn as text: an icon shows its name, not a zoom on its artwork.
  const withoutImage =
    typeof card === "object" &&
    frontImageUrl(card.slug, 256, "en") === undefined;

  // fraction of the parent card's height (from the top) that contains its artwork
  const widths =
    orientation === "portrait" ? PORTRAIT_WIDTHS : LANDSCAPE_WIDTHS;
  const parentCardSlug =
    typeof card === "object" &&
    "parent" in card &&
    typeof card.parent === "string"
      ? card.parent
      : undefined;
  // No artwork to blend in if the parent card has no image either.
  const parentSrc = parentCardSlug
    ? frontImageUrl(parentCardSlug, 256, "en")
    : undefined;
  const parentSrcSet =
    parentCardSlug && parentSrc
      ? "\n" +
        widths
          .map(
            (size) => `${frontImageUrl(parentCardSlug, size, "en")} ${size}w`,
          )
          .join(",\n")
      : undefined;

  return (
    <div
      className={cn(
        "relative",
        icon && "aspect-square overflow-hidden",
        containerClassName,
      )}
      style={{
        borderRadius,
        height: icon ? undefined : size + "em",
        aspectRatio,
        ...containerStyle,
      }}>
      <div
        className={cn(
          className,
          icon &&
            !withoutImage &&
            orientation === "portrait" &&
            "translate-y-[10%] scale-170",
          icon &&
            !withoutImage &&
            orientation === "landscape" &&
            "translate-y-[43%] scale-300",
        )}
        style={{
          borderRadius,
          ...style,
        }}
        {...revealProps}>
        <CardImage
          sizes={sizes}
          card={card}
          onClick={onClick}
          className={cn(
            "h-full w-full",
            onClick && (disabled ? "cursor-not-allowed" : "cursor-pointer"),
          )}
          style={{
            filter: `brightness(${Math.max(0, brightness * brightness)})`,
            borderRadius,
          }}
          orientation={orientation}
          language={imageLanguage}
          icon={icon}
          liveStats={stats !== undefined}
        />

        {parentCardSlug && parentSrc && (
          <div
            className="pointer-events-none absolute inset-0 h-full w-full opacity-50 mix-blend-hard-light"
            style={{
              clipPath: "inset(14% 12% 38% 12% round 8px)",
              borderRadius,
            }}>
            <img
              srcSet={parentSrcSet}
              className="h-full w-full object-cover"
              sizes={sizes}
              src={parentSrc}
              alt={parentCardSlug}
              draggable={false}
            />
          </div>
        )}

        {hotkey && (
          <div className="pointer-events-none absolute top-1 left-1 flex size-4 place-items-center overflow-hidden rounded-sm bg-taupe-700 outline-[0.1em]">
            <img
              src={`/input-prompts/keyboard_${hotkey.split(",")[0]}_outline.svg`}
              className="scale-150"
            />
          </div>
        )}

        {typeof card === "object" &&
          effectTextNumbers?.map((effectTextNumber) => (
            <EffectTextNumberComponent
              key={effectTextNumber.occurrenceIndex}
              card={card}
              occurrenceIndex={effectTextNumber.occurrenceIndex}
              value={effectTextNumber.value}
              size={size}
            />
          ))}

        {typeof card === "object" && visualEffectBox && (
          <VisualEffectBoxComponent
            card={card}
            visualEffectBox={visualEffectBox}
          />
        )}

        {selectionIndex && (
          <SelectionIndexIndicator
            index={selectionIndex}
            className="pointer-events-none top-1 right-1 size-5 text-2xs outline-[0.15em]"
          />
        )}

        {onPileDetailsClick && (
          <div
            className="absolute bottom-0.5 left-0.5 cursor-pointer rounded-md bg-taupe-700 p-0.5"
            onClick={onPileDetailsClick}>
            <PileIndicator className="h-3 w-3" />
          </div>
        )}

        {effects && effects.length > 0 && (
          <div className="absolute top-[16%] right-[4%] bottom-[45%] flex flex-col flex-wrap-reverse gap-1">
            {effects.map((effect, index) => (
              <TemporaryEffectCard
                key={index}
                effect={effect}
                size={size * 1.8}
                className="glow-5"
              />
            ))}
          </div>
        )}

        {counters !== undefined && counters.length > 0 && (
          <div className="absolute top-[38%] bottom-[45%] left-[6%] flex size-[25%] flex-col flex-wrap gap-1">
            {counters.map((counter, index) => (
              <div
                key={`${counter.type}-${index}`}
                className="relative size-full">
                <img
                  src={
                    counter.type === "golden"
                      ? "/card-overlays/golden-counter.png"
                      : "/card-overlays/counter.png"
                  }
                  alt="Counter"
                  className="size-full object-contain"
                  style={{
                    filter:
                      counter.type === "golden"
                        ? "drop-shadow(0 0 0.5em #fffacc)"
                        : `brightness(150%) hue-rotate(${globalId ** 3 + globalId * 17}deg)`,
                  }}
                />
                <span
                  className="absolute inset-0 flex items-center justify-center font-alt-stats font-bold text-black text-shadow-[0_0_0.2em] text-shadow-white"
                  style={{
                    fontSize:
                      size * 0.09 * (counter.value > 9 ? 0.8 : 1) + "em",
                  }}>
                  {counter.value}
                </span>
              </div>
            ))}
          </div>
        )}

        {stats && (
          <StatsOverlay
            stats={stats}
            orientation={orientation}
            fontSize={statsSize + "em"}
          />
        )}
      </div>
    </div>
  );
};

/**
 * HP, attack and evasion drawn over a card, where official cards print them: live stats on the board, or the printed
 * stats of a card without image.
 * @param fontSize 9% of the card's height for a portrait card, 12% for a landscape one.
 */
const StatsOverlay = ({
  stats,
  orientation,
  fontSize,
}: {
  stats: NonNullable<CardProps["stats"]>;
  orientation: Orientation;
  fontSize: string;
}) => {
  if (stats.evasionPoints === undefined)
    return (
      <div className="pointer-events-none" style={{ fontSize }}>
        <div className="absolute top-[57.3%] right-[28.5%] left-[27.5%]">
          <img src="/card-overlays/stats.png" draggable={false} />
        </div>
        <div className="absolute top-[55.7%] left-[40.5%] font-statblock text-black">
          {stats.healthPoints}
        </div>
        <p className="absolute top-[55.7%] left-[62.3%] font-statblock text-black">
          {stats.attackPoints}
        </p>
      </div>
    );

  const positionStatOverlay =
    orientation === "portrait"
      ? "absolute top-[57.3%] right-[17.1%] left-[17.7%]"
      : "absolute top-[54.5%] right-[26.5%] left-[26%] opacity-100";
  const HealthOverlay =
    orientation === "portrait"
      ? "absolute top-[55.7%] left-[30.5%] font-statblock text-black"
      : "absolute top-[52.1%] left-[36%] font-statblock text-black";
  const atkOverlay =
    orientation === "portrait"
      ? "absolute top-[55.7%] left-[72.6%] font-statblock text-black"
      : "absolute top-[52.1%] left-[66.6%] font-statblock text-black";
  const evasionOverlay =
    orientation === "portrait"
      ? stats.evasionPoints === 6 || stats.evasionPoints === 0
        ? "absolute font-statblock text-black top-[55.7%] left-[51.9%]"
        : "absolute font-statblock text-black top-[55.7%] left-[51.2%]"
      : stats.evasionPoints === 6 || stats.evasionPoints === 0
        ? "absolute font-statblock text-black top-[52.1%] left-[51.4%]"
        : "absolute font-statblock text-black top-[52.1%] left-[50.7%]";

  return (
    <div className="pointer-events-none" style={{ fontSize }}>
      <div className={positionStatOverlay}>
        <img src="/card-overlays/stats-with-evasion.png" draggable={false} />
      </div>

      <div className={HealthOverlay}>{stats.healthPoints}</div>
      <p className={atkOverlay}>{stats.attackPoints}</p>
      <p className={evasionOverlay}>{stats.evasionPoints}</p>
      <p
        className={cn(
          orientation === "portrait" &&
            "absolute top-[58.8%] font-main text-[60%] text-black",
          orientation === "landscape" &&
            "absolute top-[56.5%] font-main text-[60%] text-black",
          stats.evasionPoints === 0 || (stats.evasionPoints === 6 && "hidden"),
        )}
        style={{
          left: plusLeftPosition[orientation][stats.evasionPoints] + "%",
        }}>
        +
      </p>
      {stats.attackPoints === 6 && (
        <p
          className={cn(
            "absolute font-statblock text-black",
            orientation === "portrait"
              ? "top-[55.7%] left-[77%]"
              : "top-[52%] left-[70%]",
          )}>
          !
        </p>
      )}
    </div>
  );
};

interface NormalizedBounds {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export const CARD_TEXT_MARKER_CLASS_NAME =
  "h-full w-full rounded-[0.3em] shadow-xl/50 inset-shadow-sm inset-shadow-white backdrop-brightness-120";

export const CardTextMarker = ({
  bounds,
  children,
  paddingPercent,
}: {
  bounds: NormalizedBounds;
  paddingPercent: number;
  children: React.ReactNode;
}) => (
  <div
    className="absolute"
    style={{
      top: `${bounds.top * 100 - paddingPercent}%`,
      right: `${bounds.right * 100 - paddingPercent}%`,
      bottom: `${bounds.bottom * 100 - paddingPercent}%`,
      left: `${bounds.left * 100 - paddingPercent}%`,
    }}>
    {children}
  </div>
);

export const EffectTextNumberComponent = ({
  card,
  occurrenceIndex,
  value,
  size,
}: {
  card: { slug: string };
  occurrenceIndex: number;
  value: number;
  size: number;
}) => {
  const { numberBoxes } = useLanguageContext();
  // A custom card's boxes come with its set's catalogue, which may not be fetched yet.
  const numberBox = numberBoxes[card.slug]?.[occurrenceIndex];
  if (!numberBox) return null;
  return (
    <CardTextMarker bounds={numberBox} paddingPercent={0.3}>
      <div className="absolute inset-0 rounded-xs bg-[#ede7e2]" />
      <div
        className="absolute inset-0 flex animate-pulse items-center justify-center font-alt-stats font-bold text-black"
        style={{
          fontSize: size * (1 - (numberBox.top + numberBox.bottom)) + "em",
        }}>
        {value}
      </div>
    </CardTextMarker>
  );
};

export const VisualEffectBoxComponent = ({
  card,
  visualEffectBox,
  className,
  onClick,
  children,
}: {
  card: { slug: string };
  onClick?: () => void;
  visualEffectBox: VisualEffectBox;
  className?: string;
  children?: React.ReactNode;
}) => {
  const { boxes } = useLanguageContext();
  const dic = boxes;
  const cardBoxes = dic[card.slug as keyof typeof dic];
  if (
    !cardBoxes ||
    visualEffectBox.startIndex < 0 ||
    visualEffectBox.endIndex >= cardBoxes.length
  ) {
    return null;
  }

  const minTop = Math.min(
    ...cardBoxes
      .slice(visualEffectBox.startIndex, visualEffectBox.endIndex + 1)
      .map(({ top }) => top),
  );

  const minBottom = Math.min(
    ...cardBoxes
      .slice(visualEffectBox.startIndex, visualEffectBox.endIndex + 1)
      .map(({ bottom }) => bottom),
  );

  const minLeft = Math.min(
    ...cardBoxes
      .slice(visualEffectBox.startIndex, visualEffectBox.endIndex + 1)
      .map(({ left }) => left),
  );

  const minRight = Math.min(
    ...cardBoxes
      .slice(visualEffectBox.startIndex, visualEffectBox.endIndex + 1)
      .map(({ right }) => right),
  );

  return (
    <CardTextMarker
      bounds={{
        top: minTop,
        right: minRight,
        bottom: minBottom,
        left: minLeft,
      }}
      paddingPercent={1.2}>
      <div
        onClick={onClick}
        className={cn(CARD_TEXT_MARKER_CLASS_NAME, className)}
      />
      {children}
    </CardTextMarker>
  );
};

const PORTRAIT_WIDTHS = [128, 180, 256, 360, 512];
const LANDSCAPE_WIDTHS = [175, 245, 350, 490, 700];

export const CardImage = ({
  card,
  sizes = "256px",
  className,
  onClick,
  style,
  tooltip,
  orientation = "portrait",
  language: requestedLanguage,
  icon = false,
  liveStats = false,
}: {
  card: { slug: string } | CardType;
  sizes: string;
  className?: string;
  onClick?: () => void;
  style?: React.CSSProperties;
  tooltip?: string;
  orientation?: "portrait" | "landscape";
  language?: LANGUAGE_CODE;
  /** Square icon (Card's `icon`): only used by a card without image, which then shows its name. */
  icon?: boolean;
  /** Card draws live stats over this card: a card without image then doesn't print its own. */
  liveStats?: boolean;
}) => {
  const { aspectRatio, borderRadius } = getOrientationParameters(orientation);
  const { language: selectedLanguage } = useLanguageContext();
  // Custom images and cards without image depend on the room's custom sets.
  useCustomCardsVersion();
  const preferredLanguage = requestedLanguage ?? selectedLanguage;
  const [useEnglishFallback, setUseEnglishFallback] = useState(false);

  const cardKey = typeof card === "string" ? card : card.slug;

  useEffect(() => {
    setUseEnglishFallback(false);
  }, [cardKey, preferredLanguage]);

  const imageLanguage = useEnglishFallback
    ? DEFAULT_LANGUAGE
    : preferredLanguage;
  const src =
    typeof card === "string"
      ? `${SELF_BASE_URL}/images/back/${card}_256_${imageLanguage}.webp`
      : frontImageUrl(card.slug, 256, imageLanguage);

  // No image to request (it would not exist): the card is drawn as text, in the same box.
  if (typeof card === "object" && src === undefined)
    return (
      <CustomTextCard
        slug={card.slug}
        orientation={orientation}
        language={preferredLanguage}
        icon={icon}
        liveStats={liveStats}
        className={className}
        style={style}
        onClick={onClick}
        tooltip={tooltip}
      />
    );

  const alt = typeof card === "string" ? card : card.slug;

  const widths =
    orientation === "portrait" ? PORTRAIT_WIDTHS : LANDSCAPE_WIDTHS;

  const srcSet =
    "\n" +
    widths
      .map((size) =>
        typeof card === "string"
          ? `${SELF_BASE_URL}/images/back/${card}_${size}_${imageLanguage}.webp ${size}w`
          : `${frontImageUrl(card.slug, size, imageLanguage)} ${size}w`,
      )
      .join(",\n");

  return (
    <img
      srcSet={srcSet}
      sizes={sizes}
      src={src}
      alt={alt}
      title={tooltip}
      className={className}
      draggable={false}
      onClick={onClick}
      onError={() => {
        if (imageLanguage !== DEFAULT_LANGUAGE) {
          setUseEnglishFallback(true);
        }
      }}
      style={{ borderRadius, aspectRatio, ...style }}
    />
  );
};

/**
 * Where the parts of a card without image go: top and bottom in % of its height, sides in % of its width, font sizes
 * in cqw (% of its width, so that it scales like an image). The name and type are where an official card has its
 * title, then comes an empty artwork area, then the abilities. With stats, the abilities start below the stat band,
 * where StatsOverlay draws them (55.7% to 66.6% of a portrait card, 52.1% to 67.2% of a landscape one).
 */
const TEXT_CARD_LAYOUT = {
  portrait: {
    frame: 2.4,
    side: 7,
    title: { top: 4, bottom: 84 },
    art: { top: 17.5, bottom: 45.5 },
    abilities: { top: 57, topBelowStats: 67.5, bottom: 4.5 },
    font: { name: 6.6, longName: 5.2, type: 3.4, quote: 3.6, ability: 4 },
    // 9% of the card's height, as Card's live stats.
    statsFont: 9 * (1024 / 750),
  },
  landscape: {
    frame: 1.8,
    side: 5.5,
    title: { top: 4, bottom: 83 },
    art: { top: 18.5, bottom: 49.5 },
    abilities: { top: 53, topBelowStats: 68, bottom: 5 },
    font: { name: 4.6, longName: 3.8, type: 2.3, quote: 2.5, ability: 2.7 },
    // 12% of the card's height, as Card's live stats.
    statsFont: 12 * (750 / 1024),
  },
} as const;

/** A name longer than this is written smaller, to fit on two lines. */
const TEXT_CARD_LONG_NAME = 18;

/**
 * A custom card without image (CUSTOM_CARDS_PLAN.md §2.4: a set from a save, or a set not known yet), drawn as text
 * in the box its image would take: its name in the viewer's language, its type, its abilities and its printed stats.
 * Abilities that don't fit fade out at the bottom. As an icon, only its name.
 */
const CustomTextCard = ({
  slug,
  orientation,
  language,
  icon,
  liveStats,
  className,
  style,
  onClick,
  tooltip,
}: {
  slug: string;
  orientation: Orientation;
  language: string;
  icon: boolean;
  liveStats: boolean;
  className?: string;
  style?: React.CSSProperties;
  onClick?: () => void;
  tooltip?: string;
}) => {
  const { t } = useLanguageContext();
  const { aspectRatio, borderRadius } = getOrientationParameters(
    orientation,
    icon,
  );
  const found = customCardWithoutImage(slug);
  const card = found?.card;
  // Until its catalogue arrives, the card id stands for its name.
  const name =
    customCardName(slug, language) ??
    found?.cardId.replaceAll("_", " ") ??
    slug;
  const shown = found?.set
    ? customDisplayLanguage(found.set.summary.languages, language)
    : "en";
  const quote = (card?.i18n[shown] ?? card?.i18n.en)?.quote;
  const printed = card?.stats;
  const printedStats =
    printed?.healthPoints !== undefined && printed.attackPoints !== undefined
      ? {
          healthPoints: printed.healthPoints,
          attackPoints: printed.attackPoints,
          evasionPoints: printed.evasionPoints,
        }
      : undefined;
  const layout = TEXT_CARD_LAYOUT[orientation];
  const sides = { left: `${layout.side}%`, right: `${layout.side}%` };

  if (icon)
    return (
      <div
        className={cn(
          "@container flex items-center justify-center overflow-hidden bg-taupe-100 text-center select-none",
          className,
        )}
        style={{ aspectRatio, borderRadius, ...style }}
        title={tooltip ?? name}
        onClick={onClick}>
        <p
          className="line-clamp-3 font-main leading-none wrap-break-word text-taupe-950"
          style={{ fontSize: "16cqw", maxWidth: "84cqw" }}>
          {name}
        </p>
      </div>
    );

  return (
    <div
      className={cn(
        "@container relative overflow-hidden select-none",
        className,
      )}
      style={{ aspectRatio, borderRadius, ...style }}
      title={tooltip}
      onClick={onClick}>
      {/* The card's border and paper. */}
      <div
        className="absolute inset-0 border-taupe-800 bg-taupe-100"
        style={{ borderWidth: `${layout.frame}cqw`, borderRadius }}
      />

      <div
        className="absolute flex flex-col items-center justify-center text-center"
        style={{
          top: `${layout.title.top}%`,
          bottom: `${layout.title.bottom}%`,
          ...sides,
        }}>
        <p
          className="line-clamp-2 font-main leading-none wrap-break-word text-taupe-950"
          style={{
            fontSize: `${name.length > TEXT_CARD_LONG_NAME ? layout.font.longName : layout.font.name}cqw`,
          }}>
          {name}
        </p>
        {card && (
          <p
            className="mt-1 leading-none tracking-wide text-taupe-600 uppercase"
            style={{ fontSize: `${layout.font.type}cqw` }}>
            {t(`startStep.gameParams.decks.${card.type}`)}
          </p>
        )}
      </div>

      {/* Where the artwork would be: the quote, if any. */}
      <div
        className="absolute flex items-center justify-center overflow-hidden bg-taupe-300/60"
        style={{
          top: `${layout.art.top}%`,
          bottom: `${layout.art.bottom}%`,
          ...sides,
          borderRadius: "3cqw",
        }}>
        {quote && (
          <p
            className="line-clamp-4 px-3 text-center leading-tight text-taupe-600 italic"
            style={{ fontSize: `${layout.font.quote}cqw` }}>
            {quote}
          </p>
        )}
      </div>

      {printedStats && !liveStats && (
        <StatsOverlay
          stats={printedStats}
          orientation={orientation}
          fontSize={`${layout.statsFont}cqw`}
        />
      )}

      {card && card.effectOutcome.length > 0 && (
        <div
          className="absolute flex flex-col gap-1.5 overflow-hidden mask-b-from-80% leading-tight text-taupe-900"
          style={{
            top: `${printedStats || liveStats ? layout.abilities.topBelowStats : layout.abilities.top}%`,
            bottom: `${layout.abilities.bottom}%`,
            ...sides,
            fontSize: `${layout.font.ability}cqw`,
          }}>
          {card.effectOutcome.map((ability, index) => (
            <p key={index} className="wrap-break-word whitespace-pre-line">
              {ability}
            </p>
          ))}
        </div>
      )}
    </div>
  );
};
