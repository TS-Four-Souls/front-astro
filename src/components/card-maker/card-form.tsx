/**
 * The selected card (CUSTOM_CARDS_PLAN.md §5, steps 2 and 3): its id, type and subtype, then only the fields its type
 * has, its name and quote in each language, its abilities and tags (the effect editor), its images and boxes.
 * Each problem is shown next to the field it is about (by its path in the manifest).
 */
import type { SerializedTranslation } from "@/shared/api";
import type { CardKind } from "@/shared/effectCatalogue";
import {
  CUSTOM_CARD_LIMITS,
  customCardSlug,
  type CustomCardType,
  type CustomLanguage,
} from "@/shared/customCards";
import {
  CARD_TYPES,
  LANGUAGE_NAMES,
  REWARD_KEYS,
  allowedTags,
  cardIdProblem,
  editorKind,
  idFromName,
  imageKey,
  issuesAt,
  mainLanguage,
  orderedLanguages,
  problemCount,
  readCard,
  renameCard,
  tr,
  typeLabel,
  withType,
  type Draft,
  type DraftCard,
  type DraftImage,
  type DraftIssue,
  type DraftReward,
  type RewardKey,
  type RewardKind,
} from "@/utils/cardMaker";
import { useEffect, useId, useState } from "react";
import { useLanguageContext } from "../contexts/language-context";
import { AbilitiesEditor } from "../effect-editor/abilities-editor";
import { CardImages } from "./card-images";
import { CardPreview } from "./card-preview";
import {
  FieldGroup,
  IssueList,
  NumberField,
  SelectField,
  SmallButton,
  TextField,
} from "./fields";

const L = CUSTOM_CARD_LIMITS;

/** The fields a problem can be shown next to: any other is shown at the top of the card. */
const FIELD_PATHS = [
  "id",
  "type",
  "subtype",
  "count",
  "minimumPlayers",
  "eternalCard",
  "stats",
  "rewards",
  "i18n",
  "effectOutcome",
  "trinket",
  "guppy",
  "eternal",
  "indomitable",
  "images",
  "boxes",
  "numberBoxes",
];
const TAG_PATHS = ["trinket", "guppy", "eternal", "indomitable"];

/** Types whose copies the engine doesn't count: a character is offered once, and its starting item comes with it. */
const ONE_COPY: readonly CustomCardType[] = ["character", "eternal"];

const REWARD_LABELS: Record<RewardKey, SerializedTranslation> = {
  soul: tr("cardMaker.rewards.soul"),
  coin: tr("cardMaker.rewards.coin"),
  loot: tr("cardMaker.rewards.loot"),
  treasure: tr("cardMaker.rewards.treasure"),
};
const REWARD_KINDS: readonly {
  value: RewardKind | "";
  label: SerializedTranslation;
}[] = [
  { value: "", label: tr("cardMaker.rewards.kinds.none") },
  { value: "number", label: tr("cardMaker.rewards.kinds.number") },
  { value: "roll", label: tr("cardMaker.rewards.kinds.roll") },
  { value: "counters", label: tr("cardMaker.rewards.kinds.counters") },
  { value: "allNumber", label: tr("cardMaker.rewards.kinds.allNumber") },
  { value: "allRoll", label: tr("cardMaker.rewards.kinds.allRoll") },
];
/** "Read as a loot card's abilities.", by the kind of card the editor reads. */
const READ_AS: Record<CardKind, SerializedTranslation> = {
  item: tr("cardMaker.abilities.readAs.item"),
  trinket: tr("cardMaker.abilities.readAs.trinket"),
  loot: tr("cardMaker.abilities.readAs.loot"),
  room: tr("cardMaker.abilities.readAs.room"),
  monster: tr("cardMaker.abilities.readAs.monster"),
  event: tr("cardMaker.abilities.readAs.event"),
  curse: tr("cardMaker.abilities.readAs.curse"),
};

export interface CardFormProps {
  draft: Draft;
  card: DraftCard;
  /** The card's problems. */
  issues: readonly DraftIssue[];
  onChange: (update: (card: DraftCard) => DraftCard) => void;
  onDraftChange: (update: (draft: Draft) => Draft) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

export const CardForm = ({
  draft,
  card,
  issues,
  onChange,
  onDraftChange,
  onDuplicate,
  onDelete,
}: CardFormProps) => {
  const { t, ts, translateError } = useLanguageContext();
  const ids = useId();
  const { analysis, layout, fields } = readCard(card);
  const languages = orderedLanguages(draft.languages);
  const main = languages[0]!;
  const name = card.i18n[main]?.name.trim() || card.id;
  const hasCount = !ONE_COPY.includes(card.type);
  const at = (path: string) => issuesAt(issues, path);
  // A problem about a hidden field (the copies of a character) is shown at the top.
  const other = issues.filter(
    (issue) =>
      !FIELD_PATHS.some(
        (path) =>
          (path !== "count" || hasCount) &&
          (issue.path === path || issue.path.startsWith(`${path}.`)),
      ),
  );

  // The card's own problems about its abilities and tags, under the editor: those it doesn't say already (compared as
  // shown: the editor and the checks may say the same thing, one as a string and the other as a translation).
  const editorMessages = new Set(
    [...analysis.cardIssues.map((i) => i.message), ...analysis.tagIssues].map(
      translateError,
    ),
  );
  const abilityIssues = issues.filter(
    (issue) =>
      !issue.inEditor && !editorMessages.has(translateError(issue.message)),
  );
  const blockMessages = (block: number) =>
    abilityIssues
      .filter((issue) => {
        const match = /^effectOutcome\.(\d+)/.exec(issue.path);
        return (
          match !== null && analysis.written[Number(match[1])]?.index === block
        );
      })
      .map((issue) => translateError(issue.message));
  const cardAbilityIssues = abilityIssues.filter(
    (issue) =>
      issue.path === "effectOutcome" ||
      TAG_PATHS.some(
        (tag) => issue.path === tag || issue.path.startsWith(`${tag}.`),
      ),
  );

  const setName = (lang: CustomLanguage, value: string) =>
    onDraftChange((d) => {
      const current = d.cards.find((c) => c.uid === card.uid);
      if (current === undefined) return d;
      const text = { name: value, quote: current.i18n[lang]?.quote ?? "" };
      const named = {
        ...d,
        cards: d.cards.map((c) =>
          c.uid === card.uid ? { ...c, i18n: { ...c.i18n, [lang]: text } } : c,
        ),
      };
      // The id follows the name in the set's main language until it is edited.
      return lang === main && current.idFromName
        ? renameCard(named, card.uid, idFromName(named, current, value))
        : named;
    });
  const setQuote = (lang: CustomLanguage, quote: string) =>
    onChange((c) => ({
      ...c,
      i18n: { ...c.i18n, [lang]: { name: c.i18n[lang]?.name ?? "", quote } },
    }));
  const setImage = (lang: CustomLanguage, image: DraftImage | undefined) =>
    onDraftChange((d) => {
      const current = d.cards.find((c) => c.uid === card.uid);
      if (current === undefined) return d;
      const images = { ...d.images };
      if (image) images[imageKey(current.id, lang)] = image;
      else delete images[imageKey(current.id, lang)];
      return { ...d, images };
    });

  const eternals = draft.cards.filter((c) => c.type === "eternal");
  const problems = issues.length;

  return (
    <article className="flex flex-col gap-8" aria-labelledby={`${ids}-title`}>
      <header className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2
            id={`${ids}-title`}
            tabIndex={-1}
            className="truncate font-main text-3xl">
            {name}
          </h2>
          <p className="text-sm text-taupe-300">
            {translateError(typeLabel(card))} ·{" "}
            <span className={problems > 0 ? "text-red-300" : "text-green-300"}>
              {ts(problemCount(problems))}
            </span>
          </p>
        </div>
        <SmallButton onClick={onDuplicate}>
          {t("cardMaker.card.duplicate")}
        </SmallButton>
        <SmallButton onClick={onDelete} className="hover:bg-red-900">
          {t("cardMaker.card.delete")}
        </SmallButton>
      </header>

      {other.length > 0 && <IssueList issues={other} />}

      <FieldGroup legend={t("cardMaker.card.legend")}>
        <div className="flex flex-wrap gap-4">
          <IdField
            draft={draft}
            card={card}
            issues={at("id")}
            onDraftChange={onDraftChange}
            onChange={onChange}
          />
          <SelectField
            label={t("cardMaker.card.type")}
            value={card.type}
            options={CARD_TYPES.map((type) => ({
              value: type.type,
              label: ts(type.label),
            }))}
            hint={(() => {
              const about = CARD_TYPES.find((c) => c.type === card.type)?.about;
              return about && ts(about);
            })()}
            issues={at("type")}
            onChange={(type: CustomCardType) =>
              onChange((c) => withType(c, type))
            }
          />
          {fields.subtypes && (
            <SelectField
              label={t("cardMaker.card.subtype")}
              value={card.subtype}
              options={fields.subtypes.map((subtype) => ({
                value: subtype.value,
                label: ts(subtype.label),
              }))}
              issues={at("subtype")}
              onChange={(subtype) =>
                onChange((c) => withType(c, c.type, subtype))
              }
            />
          )}
        </div>
        <div className="flex flex-wrap gap-4">
          {hasCount && (
            <NumberField
              label={t("cardMaker.card.count")}
              value={card.count}
              min={L.defaultCountPerCard.min}
              max={L.defaultCountPerCard.max}
              placeholder="1"
              hint={t("cardMaker.card.countHint")}
              issues={at("count")}
              onChange={(count) => onChange((c) => ({ ...c, count }))}
            />
          )}
          <NumberField
            label={t("cardMaker.card.minimumPlayers")}
            value={card.minimumPlayers}
            min={1}
            max={4}
            placeholder="1"
            hint={t("cardMaker.card.minimumPlayersHint")}
            issues={at("minimumPlayers")}
            onChange={(minimumPlayers) =>
              onChange((c) => ({ ...c, minimumPlayers }))
            }
          />
          {fields.eternalCard && (
            <SelectField
              label={t("cardMaker.card.startingItem")}
              value={card.eternalCard ?? ""}
              options={[
                { value: "", label: t("cardMaker.common.none") },
                ...eternals.map((c) => ({
                  value: c.id,
                  label: `${c.i18n[main]?.name.trim() || c.id} (${c.id})`,
                })),
                ...(card.eternalCard &&
                !eternals.some((c) => c.id === card.eternalCard)
                  ? [
                      {
                        value: card.eternalCard,
                        label: t("cardMaker.card.startingItemMissing", {
                          id: card.eternalCard,
                        }),
                      },
                    ]
                  : []),
              ]}
              hint={
                eternals.length === 0
                  ? t("cardMaker.card.startingItemNone")
                  : t("cardMaker.card.startingItemHint")
              }
              issues={at("eternalCard")}
              onChange={(id) =>
                onChange((c) => ({
                  ...c,
                  eternalCard: id === "" ? undefined : id,
                }))
              }
            />
          )}
        </div>
      </FieldGroup>

      {fields.stats !== "none" && (
        <FieldGroup legend={t("cardMaker.stats.legend")}>
          {fields.statsWhy && (
            <p className="text-sm text-taupe-300">{ts(fields.statsWhy)}</p>
          )}
          <div className="flex flex-wrap gap-4">
            <NumberField
              label={t("cardMaker.stats.health")}
              value={card.stats.healthPoints}
              min={L.statValue.min}
              max={L.statValue.max}
              issues={at("stats.healthPoints")}
              onChange={(healthPoints) =>
                onChange((c) => ({ ...c, stats: { ...c.stats, healthPoints } }))
              }
            />
            <NumberField
              label={t("cardMaker.stats.attack")}
              value={card.stats.attackPoints}
              min={L.statValue.min}
              max={L.statValue.max}
              issues={at("stats.attackPoints")}
              onChange={(attackPoints) =>
                onChange((c) => ({ ...c, stats: { ...c.stats, attackPoints } }))
              }
            />
            {fields.stats === "monster" && (
              <NumberField
                label={t("cardMaker.stats.evasion")}
                value={card.stats.evasionPoints}
                min={L.evasion.min}
                max={L.evasion.max}
                hint={t("cardMaker.stats.evasionHint")}
                issues={at("stats.evasionPoints")}
                onChange={(evasionPoints) =>
                  onChange((c) => ({
                    ...c,
                    stats: { ...c.stats, evasionPoints },
                  }))
                }
              />
            )}
          </div>
          <IssueList
            issues={issues.filter((issue) => issue.path === "stats")}
          />
        </FieldGroup>
      )}

      {fields.rewards && (
        <FieldGroup legend={t("cardMaker.rewards.legend")}>
          <p className="text-sm text-taupe-300">
            {t("cardMaker.rewards.intro")}
          </p>
          <div className="flex flex-wrap gap-x-6 gap-y-3">
            {REWARD_KEYS.map((key) => (
              <RewardField
                key={key}
                label={ts(REWARD_LABELS[key])}
                reward={card.rewards[key]}
                issues={at(`rewards.${key}`)}
                onChange={(reward) =>
                  onChange((c) => ({
                    ...c,
                    rewards: { ...c.rewards, [key]: reward },
                  }))
                }
              />
            ))}
            <NumberField
              label={t("cardMaker.rewards.shopItem")}
              value={card.rewards.shopItem}
              min={L.statValue.min}
              max={L.statValue.max}
              issues={at("rewards.shopItem")}
              onChange={(shopItem) =>
                onChange((c) => ({ ...c, rewards: { ...c.rewards, shopItem } }))
              }
            />
          </div>
          <IssueList
            issues={issues.filter((issue) => issue.path === "rewards")}
          />
        </FieldGroup>
      )}

      <FieldGroup legend={t("cardMaker.text.legend")}>
        {languages.map((lang) => (
          <div
            key={lang}
            className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
            <TextField
              label={t("cardMaker.fields.nameIn", {
                language: LANGUAGE_NAMES[lang],
              })}
              value={card.i18n[lang]?.name ?? ""}
              issues={[
                ...issuesAt(issues, `i18n.${lang}.name`),
                ...issues.filter((issue) => issue.path === `i18n.${lang}`),
              ]}
              onChange={(value) => setName(lang, value)}
            />
            <TextField
              label={t("cardMaker.fields.quoteIn", {
                language: LANGUAGE_NAMES[lang],
              })}
              value={card.i18n[lang]?.quote ?? ""}
              multiline
              hint={t("cardMaker.common.optional")}
              issues={issuesAt(issues, `i18n.${lang}.quote`)}
              onChange={(value) => setQuote(lang, value)}
            />
          </div>
        ))}
        <IssueList
          issues={issues.filter((issue) =>
            /^i18n\.[a-z]+\.(?!name|quote)/.test(issue.path),
          )}
        />
      </FieldGroup>

      <section className="flex flex-col gap-2">
        <p className="text-sm text-taupe-300">
          {ts(READ_AS[analysis.cardKind])} {t("cardMaker.abilities.help")}
        </p>
        <AbilitiesEditor
          key={card.uid}
          heading="h3"
          kind={editorKind(card)}
          tags={card.tags}
          abilities={card.abilities}
          allowedTags={allowedTags(card)}
          character={card.type === "character"}
          onTagsChange={(tags) => onChange((c) => ({ ...c, tags }))}
          onAbilitiesChange={(abilities) =>
            onChange((c) => ({ ...c, abilities }))
          }
          messages={blockMessages}
        />
        <IssueList issues={cardAbilityIssues} />
      </section>

      <CardImages
        draft={draft}
        card={card}
        layout={layout}
        issues={issues}
        onImage={setImage}
        onChange={onChange}
      />

      <CardPreview draft={draft} card={card} />
    </article>
  );
};

/** The card's id: kept only once valid and unique, as images and characters point at the card by it. */
const IdField = ({
  draft,
  card,
  issues,
  onDraftChange,
  onChange,
}: {
  draft: Draft;
  card: DraftCard;
  issues: readonly DraftIssue[];
  onDraftChange: (update: (draft: Draft) => Draft) => void;
  onChange: (update: (card: DraftCard) => DraftCard) => void;
}) => {
  const { t } = useLanguageContext();
  const main = mainLanguage(draft);
  const [text, setText] = useState(card.id);
  // Renamed from elsewhere (the name in the set's main language).
  useEffect(() => setText(card.id), [card.id]);
  const problem =
    text === card.id ? undefined : cardIdProblem(text, draft.cards, card.uid);

  return (
    <TextField
      label={t("cardMaker.card.id")}
      value={text}
      issues={[
        ...(problem
          ? [
              {
                message: tr("cardMaker.card.idKept", {
                  problem,
                  id: card.id,
                }),
              },
            ]
          : []),
        ...issues,
      ]}
      hint={
        <>
          {t("cardMaker.card.idInGame", {
            slug: customCardSlug(draft.id || "set", card.id),
          })}{" "}
          {card.idFromName ? (
            t("cardMaker.card.idFollowsName", {
              language: LANGUAGE_NAMES[main],
            })
          ) : (
            <button
              type="button"
              className="cursor-pointer text-amber-200 underline hover:text-amber-100"
              onClick={() =>
                onDraftChange((d) => {
                  const current = d.cards.find((c) => c.uid === card.uid);
                  if (current === undefined) return d;
                  const followed = {
                    ...d,
                    cards: d.cards.map((c) =>
                      c.uid === card.uid ? { ...c, idFromName: true } : c,
                    ),
                  };
                  return renameCard(
                    followed,
                    card.uid,
                    idFromName(
                      followed,
                      current,
                      current.i18n[main]?.name ?? "",
                    ),
                  );
                })
              }>
              {t("cardMaker.card.followName", {
                language: LANGUAGE_NAMES[main],
              })}
            </button>
          )}
        </>
      }
      onChange={(value) => {
        setText(value);
        if (cardIdProblem(value, draft.cards, card.uid) === undefined)
          onDraftChange((d) => {
            const renamed = renameCard(d, card.uid, value);
            return {
              ...renamed,
              cards: renamed.cards.map((c) =>
                c.uid === card.uid ? { ...c, idFromName: false } : c,
              ),
            };
          });
        else if (card.idFromName)
          onChange((c) => ({ ...c, idFromName: false }));
      }}
      onBlur={() => setText(card.id)}
    />
  );
};

/** A reward: how it is given, and its number. */
const RewardField = ({
  label,
  reward,
  issues,
  onChange,
}: {
  label: string;
  reward: DraftReward | undefined;
  issues: readonly DraftIssue[];
  onChange: (reward: DraftReward | undefined) => void;
}) => {
  const { t, ts } = useLanguageContext();
  const numbered = reward?.kind === "number" || reward?.kind === "allNumber";
  return (
    <div className="flex items-start gap-2">
      <SelectField
        label={label}
        value={reward?.kind ?? ""}
        options={REWARD_KINDS.map((kind) => ({
          value: kind.value,
          label: ts(kind.label),
        }))}
        issues={numbered ? [] : issues}
        onChange={(kind) =>
          onChange(
            kind === ""
              ? undefined
              : {
                  kind,
                  value:
                    kind === "number" || kind === "allNumber"
                      ? (reward?.value ?? 1)
                      : undefined,
                },
          )
        }
      />
      {numbered && (
        <NumberField
          label={t("cardMaker.rewards.howMany", { reward: label })}
          value={reward.value}
          min={L.statValue.min}
          max={L.statValue.max}
          issues={issues}
          onChange={(value) => onChange({ ...reward, value })}
        />
      )}
    </div>
  );
};
