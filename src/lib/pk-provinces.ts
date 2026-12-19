/** Provinces accepted by FBR Digital Invoicing for seller and buyer addresses. */
export const PK_PROVINCES = [
  "Punjab",
  "Sindh",
  "Khyber Pakhtunkhwa",
  "Balochistan",
  "Islamabad Capital Territory",
  "Gilgit-Baltistan",
  "Azad Jammu and Kashmir",
] as const;

export type PkProvinceName = (typeof PK_PROVINCES)[number];

export const PK_PROVINCE_OPTIONS = PK_PROVINCES.map((name) => ({ value: name, label: name }));
