import { useKeyboardLikely } from "./useKeyboardLikely";
import { useTap } from "./useTap";

export function TalkOption({
  hint,
  label,
  disabled = false,
  onPress,
  children,
}: {
  hint: string | null;
  label?: string;
  disabled?: boolean;
  onPress: () => void;
  children: React.ReactNode;
}) {
  const press = useTap(() => {
    if (!disabled) onPress();
  });
  const keyboard = useKeyboardLikely();
  return (
    <button
      type="button"
      {...press}
      aria-label={label}
      aria-disabled={disabled}
      className="talk-option"
    >
      <span aria-hidden="true" className="talk-option__key">
        {hint && keyboard ? hint : ">"}
      </span>
      <span className="talk-option__label">{children}</span>
    </button>
  );
}
