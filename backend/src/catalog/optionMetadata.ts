// ==========================================================
// LOUIS CLUVON — PRODUCT OPTION METADATA
//
// PURPOSE:
// Define customer-facing names and colours for catalogue
// option codes used by our backend.
//
// This is temporary catalogue configuration.
// Later, the admin dashboard can manage this data in
// PostgreSQL.
// ==========================================================

// SECTION 1: Define the structure of an option value.
export type OptionValueMetadata = {
  label: string;
  hex?: string;
};

// SECTION 2: Define the structure of an option group.
export type OptionGroupMetadata = {
  label: string;
  values: Record<string, OptionValueMetadata>;
};

// SECTION 3: Approved catalogue metadata.
export const PRODUCT_OPTION_METADATA: Record<
  string,
  OptionGroupMetadata
> = {
  SIZE: {
    label: "Size",
    values: {},
  },

  COLOUR: {
    label: "Colour",
    values: {
      NOI: { label: "Noir", hex: "#111111" },
      IVO: { label: "Ivory", hex: "#F2EDE4" },
      ROS: { label: "Dusk Rose", hex: "#C48A8F" },
      TAB: { label: "Tabac", hex: "#6E4B33" },
      APR: { label: "Apricot", hex: "#E39A73" },
      CHA: { label: "Charcoal", hex: "#3B3B3B" },
      STO: { label: "Stone", hex: "#CDC5B8" },

      // The chalk-stripe colourway uses a patterned fabric.
      // This hex represents its base colour, not the pattern.
      CST: {
        label: "Charcoal Chalk-Stripe",
        hex: "#4A4A4A",
      },
    },
  },

  FINISH: {
    label: "Hardware",
    values: {
      GLD: { label: "Aged Gold" },
      PAL: { label: "Brushed Palladium" },
    },
  },
};