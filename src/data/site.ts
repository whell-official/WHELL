/** Editable storefront copy. */
export const site = {
  announcement: ["WHELL", "FIT RAT", "DROP 001"],
  tagline: "leave a legacy",
  hero: { title: "WHELL.", subtitle: "CULTURE IN MOTION.", label: "DROP 001 — FIT RAT", cta: "VIEW PRODUCT" },
  positioning:
    "WHELL is a story-driven, collectible sneaker brand that turns Indian heritage, everyday nostalgia, and global craftsmanship into wearable artifacts.",
  featuredProductIds: ["fr-01", "fr-02", "fr-03", "fr-04"],
  deliveryNote: "Delivery details will be shown at checkout.",
  /** Add real values to show them in the footer and support page. */
  contactEmail: "" as string,
  socials: [] as { label: string; url: string }[],
};

export type Site = typeof site;
