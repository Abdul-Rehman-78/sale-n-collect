/** Public annual starting price. Keep the localized pricing copy in sync. */
export const LANDING_PRICE_VALUE = 49999;

export function MarketingPricingAmount({ variant }: { variant: "hero" | "close" }) {
  return <span dir="ltr" className={`marketing-stable-price marketing-stable-price--${variant}`}>
    <span>Rs</span> {LANDING_PRICE_VALUE.toLocaleString("en-US")}
  </span>;
}
