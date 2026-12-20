import { AppLink as Link } from "@/components/loading/app-link";
import { PublicFooter } from "@/components/public-footer";
import { JadeedXBrandIcon } from "@/components/jadeedx-brand-icon";

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-[var(--color-canvas)]">
      <header className="border-b border-[var(--color-border-subtle)] px-6 py-4">
        <Link href="/login" className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--color-ink)]">
          <JadeedXBrandIcon className="size-8 rounded-lg" />
          Amekit Sales and Collect
        </Link>
      </header>
      <main className="flex-1">{children}</main>
      <PublicFooter />
    </div>
  );
}
