import { useLoaderData } from "react-router";
import { SpriteEditor } from "../../components/sprite/SpriteEditor";
import { fetchTiles, fetchTilesets } from "../../lib/api";
import { requireAdmin } from "../../lib/auth";

export async function clientLoader() {
  await requireAdmin();
  const [tiles, tilesets] = await Promise.all([fetchTiles(), fetchTilesets()]);
  return { tiles, tilesets };
}

export default function SpritePage() {
  const { tiles, tilesets } = useLoaderData<typeof clientLoader>();
  return <SpriteEditor tiles={tiles} tilesets={tilesets} />;
}
