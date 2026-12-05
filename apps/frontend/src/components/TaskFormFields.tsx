import { Tag, X } from "lucide-react";
import type { InputHTMLAttributes, KeyboardEvent } from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

/** Focuses a text field and places the caret after its current value.
 * @param element Input or textarea receiving focus, or `null` before mount.
 * @returns No value.
 */
const focusTextFieldAtEnd = (element: HTMLInputElement | HTMLTextAreaElement | null): void => {
  if (element === null) return;
  element.focus();
  const end = element.value.length;
  element.setSelectionRange(end, end);
};

/** Renders a text input that places its caret at the end when autofocus is enabled.
 * @param props Standard HTML input attributes.
 * @returns The input element.
 */
export const AutoFocusTextInput = (props: InputHTMLAttributes<HTMLInputElement>) => {
  const inputRef = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (props.autoFocus) focusTextFieldAtEnd(inputRef.current);
  }, [props.autoFocus]);
  return <input {...props} ref={inputRef} />;
};

/**
 * Props for a textarea that automatically adjusts its height to its content.
 *
 * @typedef {Object} AutoGrowTextareaProps
 * @property {string} value - Current textarea value.
 * @property onChange - Handles value changes.
 * @property {string} ariaLabel - Accessible name for the control.
 * @property {string} [id] - Unique element ID.
 * @property {string} [placeholder] - Placeholder text shown in the field.
 * @property {boolean} [autoFocus] - Whether to focus the field after rendering.
 * @property {boolean} [required] - Whether the field is required.
 * @property {string} [className] - Additional CSS classes for the element.
 * @property [onKeyDown] - Handles key presses.
 * @property {React.ClipboardEventHandler<HTMLTextAreaElement>} [onPaste] - Handles paste events.
 */
export type AutoGrowTextareaProps = {
  value: string;

  onChange: (value: string) => void;

  ariaLabel: string;

  id?: string;

  placeholder?: string;

  autoFocus?: boolean;

  required?: boolean;

  className?: string;

  onKeyDown?: (event: KeyboardEvent<HTMLTextAreaElement>) => void;

  onPaste?: React.ClipboardEventHandler<HTMLTextAreaElement>;
};

/**
 * Renders a textarea whose height follows the amount of entered text.
 *
 * @param {AutoGrowTextareaProps} parameter1
 * @returns The auto-growing textarea element.
 */
export const AutoGrowTextarea = ({
  value,
  onChange,
  ariaLabel,
  id,
  placeholder,
  autoFocus,
  required,
  className,
  onKeyDown,
  onPaste,
}: AutoGrowTextareaProps) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  /**
   * Reset the previous height before measuring so the field can shrink with its content.
   */
  const resize = () => {
    const textarea = textareaRef.current;
    if (textarea === null) return;
    textarea.style.height = "auto";
    textarea.style.height = `${textarea.scrollHeight}px`;
  };
  useEffect(resize, [value]);
  useLayoutEffect(() => {
    if (autoFocus) focusTextFieldAtEnd(textareaRef.current);
  }, [autoFocus]);
  return (
    <textarea
      ref={textareaRef}
      id={id}
      aria-label={ariaLabel}
      autoFocus={autoFocus}
      required={required}
      className={className}
      placeholder={placeholder}
      rows={1}
      value={value}
      onChange={(event) => {
        onChange(event.target.value);
        resize();
      }}
      onInput={resize}
      onKeyDown={onKeyDown}
      onPaste={onPaste}
    />
  );
};

/**
 * Values and handlers for the label picker.
 *
 * @typedef {Object} LabelPickerProps
 * @property {Array<string>} selected - Currently selected labels.
 * @property {Array<string>} options - Available labels for this component.
 * @property {string} inputLabel - Accessible label for the input.
 * @property {string} inputValue - Current input value.
 * @property onInputChange - Handles input text changes.
 * @property onChange - Handles selection changes.
 * @property {boolean} [autoFocus] - Whether to focus the field after rendering.
 */
type LabelPickerProps = {
  selected: Array<string>;

  options: Array<string>;

  inputLabel: string;

  inputValue: string;

  onInputChange: (value: string) => void;

  onChange: (labels: Array<string>) => void | Promise<unknown>;

  autoFocus?: boolean;
};

/**
 * Trims whitespace and removes duplicate labels regardless of letter case.
 *
 * @param {Array<string>} labels
 * @returns {Array<string>}
 */
export const normalizeLabels = (labels: Array<string>): Array<string> =>
  labels.reduce<Array<string>>((result, label) => {
    const normalized = label.trim();
    return normalized && !result.some((item) => item.toLocaleLowerCase() === normalized.toLocaleLowerCase())
      ? [...result, normalized]
      : result;
  }, []);

/**
 * Allows label editing and rolls back the local change if saving fails.
 *
 * @param {LabelPickerProps} parameter1
 * @returns The label picker element.
 */
export const LabelPicker = ({
  selected,
  options,
  inputLabel,
  inputValue,
  onInputChange,
  onChange,
  autoFocus = false,
}: LabelPickerProps) => {
  const [focused, setFocused] = useState(false);
  const [current, setCurrent] = useState<Array<string>>(selected);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => setCurrent(selected), [selected]);
  useLayoutEffect(() => {
    if (autoFocus) focusTextFieldAtEnd(inputRef.current);
  }, [autoFocus]);
  /**
   * Show the update immediately, but restore the selection if the API call fails.
   *
   * @param {Array<string>} labels
   */
  const commit = async (labels: Array<string>) => {
    /** Normalize labels to remove empty values and case-insensitive duplicates before saving. */
    const next = normalizeLabels(labels);
    setCurrent(next);
    try {
      await onChange(next);
    } catch {
      /** If the API call fails, restore the last confirmed value from props. */
      setCurrent(selected);
    }
  };
  const addLabel = async (label: string) => {
    /** Clear the input and suggestions immediately, and submit only a new label. */
    const next = normalizeLabels([...current, label]);
    onInputChange("");
    setFocused(false);
    if (next.length !== current.length) await commit(next);
  };
  const suggestions = normalizeLabels(options)
    .filter((label) => !current.some((item) => item.toLocaleLowerCase() === label.toLocaleLowerCase()))
    .filter(
      (label) =>
        !inputValue.trim() || label.toLocaleLowerCase().includes(inputValue.trim().toLocaleLowerCase()),
    )
    .slice(0, 8);
  const updateInput = (value: string) => {
    if (!value.includes(",")) {
      onInputChange(value);
      return;
    }
    /** A comma commits one or more labels; keep the final fragment as a draft. */
    const pieces = value.split(",");
    const next = normalizeLabels([...current, ...pieces.slice(0, -1)]);
    if (next.length !== current.length) void commit(next);
    onInputChange(pieces.at(-1) ?? "");
  };
  return (
    <div className="label-picker">
      <div
        className="label-picker-control"
        onFocus={() => setFocused(true)}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false);
        }}
      >
        {current.map((label) => (
          <span className="label-picker-chip" key={label}>
            <Tag size={13} aria-hidden="true" />
            {label}
            <button
              type="button"
              aria-label={`Remove label ${label}`}
              onClick={() => void commit(current.filter((item) => item !== label))}
            >
              <X size={13} aria-hidden="true" />
            </button>
          </span>
        ))}
        <input
          ref={inputRef}
          aria-label={inputLabel}
          value={inputValue}
          placeholder={current.length ? "Add another label" : "Type a label"}
          onClick={() => setFocused(true)}
          onChange={(event) => {
            setFocused(true);
            updateInput(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              if (inputValue.trim()) void addLabel(inputValue);
            }
            if (event.key === "Backspace" && !inputValue && current.length) void commit(current.slice(0, -1));
            if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              onInputChange("");
              event.currentTarget.blur();
            }
          }}
        />
      </div>
      {focused && suggestions.length > 0 ? (
        <div className="label-picker-suggestions" role="listbox" aria-label="Suggested labels">
          {suggestions.map((label) => (
            <button
              type="button"
              role="option"
              aria-selected="false"
              key={label}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => void addLabel(label)}
            >
              <Tag size={14} aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      ) : null}
      <small>Press Enter to add a label. Use Backspace to remove the last one.</small>
    </div>
  );
};
