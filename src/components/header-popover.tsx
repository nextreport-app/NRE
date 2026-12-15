"use client";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
const menuEvent = "nextreport:header-menu-open";
export function DropdownArrow() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M2 7h20L12 18Z" />
    </svg>
  );
}
export function HeaderPopover({
  id,
  label,
  trigger,
  leading,
  children,
  className = "",
  onOpen,
}: {
  id: string;
  label: string;
  trigger: ReactNode;
  leading?: ReactNode;
  children: ReactNode;
  className?: string;
  onOpen?: () => void;
}) {
  const path = usePathname(),
    root = useRef<HTMLDivElement>(null),
    toggle = useRef<HTMLButtonElement>(null);
  const [openFor, setOpenFor] = useState<string | null>(null),
    open = openFor === path;
  function show() {
    setOpenFor(path);
    window.dispatchEvent(new CustomEvent(menuEvent, { detail: id }));
    onOpen?.();
  }
  useEffect(() => {
    const closeOther = (e: Event) => {
      if ((e as CustomEvent).detail !== id) setOpenFor(null);
    };
    window.addEventListener(menuEvent, closeOther);
    return () => window.removeEventListener(menuEvent, closeOther);
  }, [id]);
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const panel = root.current?.querySelector<HTMLElement>(
        "[data-header-panel]",
      );
      if (!panel) return;
      panel.style.transform = "";
      const rect = panel.getBoundingClientRect();
      const shift =
        Math.max(12, Math.min(rect.left, document.documentElement.clientWidth - rect.width - 12)) -
        rect.left;
      panel.style.transform = `translateX(${shift}px)`;
    };
    place();
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpenFor(null);
    };
    window.addEventListener("resize", place);
    document.addEventListener("pointerdown", outside);
    return () => {
      window.removeEventListener("resize", place);
      document.removeEventListener("pointerdown", outside);
    };
  }, [open]);
  return (
    <div
      ref={root}
      className={`nre-header-popover ${className}`}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpenFor(null);
      }}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("a")) setOpenFor(null);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          setOpenFor(null);
          toggle.current?.focus();
        }
        if (e.key === "ArrowDown" && e.target === toggle.current) {
          e.preventDefault();
          show();
          requestAnimationFrame(() =>
            root.current
              ?.querySelector<HTMLElement>(
                "[data-header-panel] a,[data-header-panel] button",
              )
              ?.focus(),
          );
        }
      }}
    >
      {leading}
      <button
        ref={toggle}
        type="button"
        className="nre-header-menu-trigger"
        aria-label={label}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => (open ? setOpenFor(null) : show())}
      >
        {trigger}
      </button>
      <div
        id={id}
        data-header-panel
        hidden={!open}
        className="nre-header-panel"
      >
        {children}
      </div>
    </div>
  );
}
