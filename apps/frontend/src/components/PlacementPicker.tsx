import { ChevronDown } from "lucide-react";
import type { ReactElement } from "react";
import { useEffect, useRef, useState } from "react";
import type { PlacementOption } from "../taskAppUtils";

/** Props for a project, section, or Inbox destination picker.
 * @property {string} ariaLabel Accessible name for the combobox.
 * @property {string} optionsLabel Accessible name for the listbox.
 * @property {string} [id] Optional trigger identifier for a visible label.
 * @property {string} value Currently selected destination identifier.
 * @property {Array<PlacementOption>} options Available destinations and their nesting depth.
 * @property {(value: string) => void} onChange Updates the selected destination.
 * @property {string} className Optional wrapper class for context-specific sizing.
 */
type PlacementPickerProps = {
  ariaLabel: string;
  optionsLabel: string;
  id?: string;
  value: string;
  options: Array<PlacementOption>;
  onChange: (value: string) => void;
  className: string;
};

/** Renders a controlled, keyboard-selectable list of task destinations.
 * @param {PlacementPickerProps} props Accessible labels, current selection, options, and change callback.
 * @returns {ReactElement} The combobox trigger and its optional listbox.
 */
export const PlacementPicker = ({
  ariaLabel,
  optionsLabel,
  id,
  value,
  options,
  onChange,
  className,
}: PlacementPickerProps): ReactElement => {
  const [isOpen, setIsOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const selectedOption = options.find((option) => option.value === value);

  useEffect(() => {
    if (!isOpen) return;
    const closeOnOutsidePointer = (event: globalThis.PointerEvent) => {
      if (event.target instanceof Node && !pickerRef.current?.contains(event.target)) setIsOpen(false);
    };
    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [isOpen]);

  return (
    <div className={`placement-picker ${className}`} ref={pickerRef}>
      <button
        ref={triggerRef}
        type="button"
        id={id}
        className="placement-picker-trigger"
        role="combobox"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((open) => !open)}
      >
        <span>{selectedOption?.label ?? "Select location"}</span>
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      {isOpen ? (
        <div className="placement-picker-options" role="listbox" aria-label={optionsLabel}>
          {options.map((option) => (
            <div
              key={option.value}
              tabIndex={0}
              style={{ paddingLeft: `${9 + option.indentLevel * 16}px`, textAlign: "left" }}
              role="option"
              aria-selected={option.value === value}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onChange(option.value);
                  setIsOpen(false);
                  triggerRef.current?.focus();
                }
              }}
              onClick={(event) => {
                event.preventDefault();
                onChange(option.value);
                setIsOpen(false);
                triggerRef.current?.focus();
              }}
            >
              {option.label}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
};
