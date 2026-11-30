export type ProductCategory = "Phone" | "IoT";
export const PRODUCT_CATEGORY_MAPPING: Record<string, ProductCategory> = {
  "Moto Edge": "Phone", "Moto G": "Phone", "Moto E": "Phone", FCNT: "Phone", Signature: "Phone", Razr: "Phone",
  "Watch/Band": "IoT", Earbuds: "IoT", Tag: "IoT", Glasses: "IoT", Accessories: "IoT", PIN: "IoT",
};
export function canonicalProductFamily(value: string): string {
  const name = value.trim();
  return Object.keys(PRODUCT_CATEGORY_MAPPING).find(family => family.toLowerCase() === name.toLowerCase()) ?? name;
}
export function productCategory(family: string): ProductCategory | null {
  return PRODUCT_CATEGORY_MAPPING[canonicalProductFamily(family)] ?? null;
}
export function swHeatmapProfile(family="") {
  switch (canonicalProductFamily(family)) {
    case "Watch/Band": return "watch";
    case "Earbuds": return "earbuds";
    default: return null;
  }
}
