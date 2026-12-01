/**
 * The player at each rung has Sharp, Toughness and Agility at the rung and holds
 * the sword that asks for it, because the sword is the weapon every other weapon
 * on a rung is priced against (`docs/notes.md`, "Every weapon sits on one ladder").
 */
export const SWORD_RUNGS: readonly { rung: number; sword: string }[] = [
  { rung: 10, sword: "iron-sword" },
  { rung: 15, sword: "knights-sword" },
  { rung: 33, sword: "tempered-longsword" },
];

/** Null below the first rung, where the player keeps the sword its own kit rolls. */
export function swordAtLevel(level: number): string | null {
  let sword: string | null = null;
  for (const rung of SWORD_RUNGS) {
    if (rung.rung <= level) sword = rung.sword;
  }
  return sword;
}
