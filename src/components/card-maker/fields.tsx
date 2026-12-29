/** The card maker's form fields: a label on each, its hint and its problems tied to it (aria-describedby). */
import type { SerializedTranslation } from "@/shared/api";
import { cn } from "@/utils/cn";
import { useId, type ButtonHTMLAttributes, type ReactNode } from "react";
import { useLanguageContext } from "../contexts/language-context";

/** A problem's message: the card maker's own (a translation), or the shared checks' and the server's. */
export interface IssueMessage {
  message: string | SerializedTranslation;
}

export const inputClass = (invalid: boolean) =>
  cn(
    "rounded-md border-2 bg-taupe-900 px-2 py-1.5 text-sm text-white outline-none placeholder:text-taupe-400 focus:border-amber-300/70",
    invalid ? "border-red-400/70" : "border-taupe-600",
  );

export const SmallButton = ({
  className,
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button
    type={type}
    {...props}
    className={cn(
      "cursor-pointer rounded-md bg-taupe-700 px-3 py-1.5 text-sm transition-colors hover:bg-taupe-600 disabled:cursor-not-allowed disabled:opacity-50",
      className,
    )}
  />
);

/** The ids a field is described by, the ones there are. */
export const describedBy = (...ids: (string | false | undefined)[]) =>
  ids.filter(Boolean).join(" ") || undefined;

/** Problems, under the field they are about: each message once. */
export const IssueList = ({
  id,
  issues,
  className,
}: {
  id?: string;
  issues: readonly IssueMessage[];
  className?: string;
}) => {
  const { translateError } = useLanguageContext();
  if (issues.length === 0) return null;
  const messages = new Set(
    issues.map((issue) => translateError(issue.message)),
  );
  return (
    <ul
      id={id}
      className={cn("flex flex-col gap-0.5 text-sm text-red-300", className)}>
      {[...messages].map((message) => (
        <li key={message}>{message}</li>
      ))}
    </ul>
  );
};

interface FieldProps {
  label: string;
  hint?: ReactNode;
  issues?: readonly IssueMessage[];
  className?: string;
}

/** A labelled field: `render` gets the input's id, and what describes it. */
const Field = ({
  label,
  hint,
  issues = [],
  className,
  render,
}: FieldProps & {
  render: (
    id: string,
    describedBy: string | undefined,
    invalid: boolean,
  ) => ReactNode;
}) => {
  const id = useId();
  const invalid = issues.length > 0;
  return (
    <div className={cn("flex min-w-0 flex-col gap-1", className)}>
      <label htmlFor={id} className="text-xs text-taupe-300">
        {label}
      </label>
      {render(
        id,
        describedBy(
          hint !== undefined && `${id}-hint`,
          invalid && `${id}-issues`,
        ),
        invalid,
      )}
      {hint !== undefined && (
        <p id={`${id}-hint`} className="text-xs text-taupe-400">
          {hint}
        </p>
      )}
      <IssueList id={`${id}-issues`} issues={issues} />
    </div>
  );
};

export const TextField = ({
  value,
  onChange,
  onBlur,
  placeholder,
  maxLength,
  multiline,
  ...field
}: FieldProps & {
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  placeholder?: string;
  maxLength?: number;
  multiline?: boolean;
}) => (
  <Field
    {...field}
    render={(id, described, invalid) =>
      multiline ? (
        <textarea
          id={id}
          value={value}
          rows={2}
          maxLength={maxLength}
          placeholder={placeholder}
          aria-describedby={described}
          aria-invalid={invalid || undefined}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
          className={cn(inputClass(invalid), "resize-y")}
        />
      ) : (
        <input
          id={id}
          type="text"
          value={value}
          maxLength={maxLength}
          placeholder={placeholder}
          spellCheck={false}
          aria-describedby={described}
          aria-invalid={invalid || undefined}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
          className={inputClass(invalid)}
        />
      )
    }
  />
);

export const NumberField = ({
  value,
  onChange,
  min,
  max,
  placeholder,
  ...field
}: FieldProps & {
  value: number | undefined;
  /** Undefined when the field is emptied. */
  onChange: (value: number | undefined) => void;
  min?: number;
  max?: number;
  placeholder?: string;
}) => (
  <Field
    {...field}
    render={(id, described, invalid) => (
      <input
        id={id}
        type="number"
        inputMode="numeric"
        step={1}
        min={min}
        max={max}
        placeholder={placeholder}
        value={value === undefined || Number.isNaN(value) ? "" : value}
        aria-describedby={described}
        aria-invalid={invalid || undefined}
        onChange={(e) =>
          onChange(
            Number.isNaN(e.target.valueAsNumber)
              ? undefined
              : e.target.valueAsNumber,
          )
        }
        className={cn(inputClass(invalid), "w-24")}
      />
    )}
  />
);

export const SelectField = <T extends string>({
  value,
  onChange,
  options,
  ...field
}: FieldProps & {
  value: T;
  onChange: (value: T) => void;
  options: readonly { value: T; label: string }[];
}) => (
  <Field
    {...field}
    render={(id, described, invalid) => (
      <select
        id={id}
        value={value}
        aria-describedby={described}
        aria-invalid={invalid || undefined}
        onChange={(e) => onChange(e.target.value as T)}
        className={cn(inputClass(invalid), "cursor-pointer")}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    )}
  />
);

/** A group of fields with a heading (a fieldset, for screen readers). */
export const FieldGroup = ({
  legend,
  children,
  className,
}: {
  legend: string;
  children: ReactNode;
  className?: string;
}) => (
  <fieldset className={cn("flex min-w-0 flex-col gap-3", className)}>
    <legend className="mb-2 text-sm text-taupe-300 uppercase">{legend}</legend>
    {children}
  </fieldset>
);
