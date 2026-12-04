import { IconDice } from "@tabler/icons-react";
import { useEffect, useId, useRef } from "react";
import { MAX_CHARACTER_NAME_LENGTH } from "../lib/characterName";
import { randomCharacterName } from "../lib/randomCharacterName";
import { SYSTEM_MONO } from "./door";

/**
 * The name field. A `suggested` name is shown greyed, and the first key typed
 * replaces it whole instead of being added to it, so nobody has to clear a
 * name they did not choose before writing their own. `onChange` says whether
 * the new name was typed or suggested.
 */
export function CharacterNameField({
  value,
  disabled,
  onChange,
  suggested = false,
}: {
  value: string;
  disabled: boolean;
  onChange: (name: string, typed: boolean) => void;
  suggested?: boolean;
}) {
  const id = useId();
  const ref = useRef<HTMLInputElement>(null);

  /**
   * Listened to natively: React's `onBeforeInput` is built on the legacy
   * `textInput` event, which carries no `inputType` and never fires for a
   * deletion, and both are needed to replace the suggestion.
   */
  useEffect(() => {
    const input = ref.current;
    if (!input || !suggested) return;
    const onBeforeInput = (event: InputEvent) => {
      if (event.inputType.startsWith("insert")) {
        event.preventDefault();
        const typed = event.data ?? event.dataTransfer?.getData("text/plain") ?? "";
        onChange(typed.slice(0, MAX_CHARACTER_NAME_LENGTH), true);
      } else if (event.inputType.startsWith("delete")) {
        event.preventDefault();
        onChange("", true);
      }
    };
    input.addEventListener("beforeinput", onBeforeInput);
    return () => input.removeEventListener("beforeinput", onBeforeInput);
  }, [suggested, onChange]);

  return (
    <div className="flex w-full flex-col gap-1">
      <label htmlFor={id} className="text-[10px] uppercase tracking-widest text-paper/60">
        Name
      </label>
      <div className="flex gap-2">
        <input
          ref={ref}
          id={id}
          className={`min-w-0 flex-1 border-2 border-paper/40 bg-transparent px-3 py-2 text-base placeholder:text-paper/30 focus:border-paper focus:outline-none disabled:opacity-50 ${suggested ? "text-paper/50" : "text-paper"}`}
          style={{ fontFamily: SYSTEM_MONO }}
          autoFocus
          autoCapitalize="words"
          autoCorrect="off"
          spellCheck={false}
          autoComplete="off"
          maxLength={MAX_CHARACTER_NAME_LENGTH}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value, true)}
        />
        <button
          type="button"
          aria-label="Randomise"
          title="Randomise"
          className="flex w-11 shrink-0 items-center justify-center border-2 border-paper/40 text-paper hover:border-paper hover:bg-paper hover:text-ink disabled:opacity-50"
          disabled={disabled}
          onClick={() => onChange(randomCharacterName(), false)}
        >
          <IconDice size={20} stroke={2} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
