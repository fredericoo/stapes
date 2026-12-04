declare module "virtual:atlas" {
  export const atlas: import("./lib/atlas").Atlas;
  /** `surface.png`: one pixel per cell of the surface, north up. */
  export const surfaceUrl: string;
}
