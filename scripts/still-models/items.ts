import type { PropModel } from "../prop-model";
import { FOOD } from "./food";
import { GEAR } from "./gear";
import { SPOILS } from "./spoils";

/** Things that lie on the ground until somebody picks them up, by tile id. */
export const MODELS: Record<string, PropModel> = { ...FOOD, ...GEAR, ...SPOILS };
