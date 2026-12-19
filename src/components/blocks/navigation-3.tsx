"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Menu, X } from "lucide-react";
import { cn } from "@/lib/utils";

export type Navigation3Link = {
  label: string;
  href: string;
};

export type Navigation3Props = {
  brand: ReactNode;
  brandHref?: string;
  brandAriaLabel?: string;
  links: Navigation3Link[];
  loginHref?: string;
  loginLabel?: string;
  primaryHref?: string;
  primaryLabel?: string;
  menuTrailing?: ReactNode;
  /** Rendered as the first item in desktop and mobile primary nav (e.g. language menu). */
  navLeadingSlot?: ReactNode;
  mobileLeadingSlot?: ReactNode;
  primaryExternal?: boolean;
  navigationLabel?: string;
  openMenuLabel?: string;
  closeMenuLabel?: string;
  className?: string;
  style?: React.CSSProperties;
};

export function Navigation3({
  brand,
  brandHref = "/",
  brandAriaLabel = "Home",
  links,
  loginHref = "/login",
  loginLabel = "Sign in",
  primaryHref = "/login",
  primaryLabel = "Get started",
  menuTrailing,
  navLeadingSlot,
  mobileLeadingSlot,
  primaryExternal = false,
  navigationLabel = "Main navigation",
  openMenuLabel = "Open navigation menu",
  closeMenuLabel = "Close navigation menu",
  className,
  style,
}: Navigation3Props) {
  const menu = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const closer = useRef<HTMLButtonElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuId = useId();

  const closeMenu = useCallback(() => {
    menu.current?.close();
  }, []);

  const openMenu = useCallback(() => {
    menu.current?.showModal();
    closer.current?.focus();
    setMenuOpen(true);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const desktop = window.matchMedia("(min-width: 1100px)");
    const onResize = () => { if (desktop.matches) menu.current?.close(); };
    desktop.addEventListener("change", onResize);
    return () => {
      document.body.style.overflow = previous;
      desktop.removeEventListener("change", onResize);
    };
  }, [menuOpen]);

  return (
    <>
      <header
        className={cn("nav-3", className)}
        style={style}
        data-nav-3-root
      >
        <div className="nav-3-shell">
          <Link href={brandHref} className="nav-3-brand marketing-focus-ring" aria-label={brandAriaLabel}>
            {brand}
          </Link>

          <nav className="nav-3-links" aria-label={navigationLabel}>
            <ul className="nav-3-links-list">
              {navLeadingSlot ? <li className="nav-3-links-slot">{navLeadingSlot}</li> : null}
              {links.map((link) => (
                <li key={link.href}>
                  <a href={link.href} className="nav-3-link marketing-focus-ring">
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <div className="nav-3-actions">
            {menuTrailing ? <div className="nav-3-trailing">{menuTrailing}</div> : null}
            <Link href={loginHref} className="nav-3-btn nav-3-btn--ghost marketing-focus-ring">
              {loginLabel}
            </Link>
            <Link href={primaryHref} className="nav-3-btn nav-3-btn--primary marketing-focus-ring"
              {...(primaryExternal ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
              {primaryLabel}
            </Link>
            <button
              ref={opener}
              type="button"
              className="nav-3-menu-button marketing-focus-ring"
              onClick={openMenu}
              aria-expanded={menuOpen}
              aria-label={openMenuLabel}
              aria-controls={menuId}
            >
              <Menu className="size-6" strokeWidth={1.75} aria-hidden />
            </button>
          </div>
        </div>
      </header>

      <dialog
        ref={menu}
        id={menuId}
        className="nav-3-mobile-dialog"
        aria-label={navigationLabel}
        onClose={() => {
          setMenuOpen(false);
          opener.current?.focus();
        }}
      >
        <div className="nav-3-mobile-top">
          <Link href={brandHref} className="nav-3-brand" onClick={closeMenu}>
            {brand}
          </Link>
          <button
            ref={closer}
            type="button"
            className="nav-3-menu-button marketing-focus-ring"
            onClick={closeMenu}
            aria-label={closeMenuLabel}
            autoFocus
          >
            <X className="size-6" aria-hidden />
          </button>
        </div>

        <nav className="nav-3-mobile-nav" aria-label={navigationLabel}>
          <ul className="nav-3-mobile-links">
            {!mobileLeadingSlot && navLeadingSlot ? <li className="nav-3-mobile-links-slot">{navLeadingSlot}</li> : null}
            {links.map((link) => (
              <li key={link.href}>
                <a href={link.href} className="nav-3-mobile-link marketing-focus-ring" onClick={closeMenu}>
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        {mobileLeadingSlot}

        {menuTrailing ? <div className="nav-3-mobile-trailing">{menuTrailing}</div> : null}

        <div className="nav-3-mobile-actions">
          <Link href={loginHref} className="nav-3-btn nav-3-btn--ghost w-full" onClick={closeMenu}>
            {loginLabel}
          </Link>
          <Link href={primaryHref} className="nav-3-btn nav-3-btn--primary w-full marketing-focus-ring" onClick={closeMenu}
            {...(primaryExternal ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
            {primaryLabel}
          </Link>
        </div>
      </dialog>
    </>
  );
}
