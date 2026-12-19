/** Hardcoded page-2 flyers. A company prints one only after a superadmin grant. */

export const COLLECTION_FLYERS = [
  {
    id: "mab-consultancy",
    name: "Professional tax & consultancy flyer",
  },
] as const;

export type CollectionFlyerId = (typeof COLLECTION_FLYERS)[number]["id"];
export type CollectionFlyer = (typeof COLLECTION_FLYERS)[number];

export function collectionFlyerById(id: string | null | undefined): CollectionFlyer | null {
  if (!id) return null;
  return COLLECTION_FLYERS.find((flyer) => flyer.id === id) ?? null;
}
