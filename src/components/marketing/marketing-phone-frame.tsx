import Image from "next/image";
import type { ReactNode } from "react";
import type { AppLocale } from "@/lib/i18n/locale";
import { cn } from "@/lib/utils";

export function marketingAssetPath(base: string, locale: AppLocale): string {
  return locale === "ur-ar" ? `/marketing/${base}-urdu.jpg` : `/marketing/${base}.jpg`;
}

type MarketingPhoneFrameProps = {
  alt: string;
  className?: string;
  frameClassName?: string;
  /** Lock viewport to mobile aspect ratio; image fills with object-cover (mixed aspect assets). */
  uniformScreen?: boolean;
  children?: ReactNode;
  src?: string;
  width?: number;
  height?: number;
  sizes?: string;
  priority?: boolean;
};

export function MarketingPhoneFrame({
  src,
  alt,
  width = 390,
  height = 844,
  className,
  frameClassName,
  sizes = "(max-width: 768px) 280px, 220px",
  priority,
  uniformScreen = false,
  children,
}: MarketingPhoneFrameProps) {
  const screen = children ?? (
    src ? (
      <Image
        src={src}
        alt={alt}
        width={width}
        height={height}
        sizes={sizes}
        preload={priority}
        className={cn(
          uniformScreen
            ? "marketing-img-outline block h-full w-full object-cover object-top"
            : "marketing-img-outline block h-auto w-full",
          className,
        )}
      />
    ) : null
  );

  return (
    <div
      className={cn(
        "mx-auto overflow-hidden rounded-[28px] border-[10px] border-[#131313] bg-[#131313]",
        frameClassName,
      )}
    >
      {uniformScreen || children ? (
        <div
          className="marketing-phone-frame-screen aspect-[390/844] w-full overflow-hidden bg-white"
          role={children ? "group" : undefined}
          aria-label={children ? alt : undefined}
        >
          <div className="flex h-full min-h-0 w-full flex-col">{screen}</div>
        </div>
      ) : (
        screen
      )}
    </div>
  );
}

type LocaleMarketingImageProps = {
  base: string;
  locale: AppLocale;
  alt: string;
  width: number;
  height: number;
  className?: string;
  sizes?: string;
  priority?: boolean;
};

/** Renders en/ur and ur-ar layers with a 200ms opacity crossfade. */
export function LocaleMarketingImage({
  base,
  locale,
  alt,
  width,
  height,
  className,
  sizes,
  priority,
}: LocaleMarketingImageProps) {
  const enSrc = marketingAssetPath(base, "en");
  const urArSrc = marketingAssetPath(base, "ur-ar");
  const showUrdu = locale === "ur-ar";

  return (
    <div className="relative">
      <Image
        src={enSrc}
        alt={alt}
        width={width}
        height={height}
        sizes={sizes}
        preload={priority && !showUrdu}
        aria-hidden={showUrdu}
        className={cn(
          "marketing-locale-img marketing-img-outline h-auto w-full",
          showUrdu && "marketing-locale-img--hidden",
          className
        )}
      />
      <Image
        src={urArSrc}
        alt={alt}
        width={width}
        height={height}
        sizes={sizes}
        preload={priority && showUrdu}
        aria-hidden={!showUrdu}
        className={cn(
          "marketing-locale-img marketing-img-outline h-auto w-full",
          !showUrdu && "marketing-locale-img--hidden",
          className
        )}
      />
    </div>
  );
}
