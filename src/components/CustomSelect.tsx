"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { createPortal } from "react-dom";

export interface SelectOption { value: string; label: string }

interface CustomSelectProps {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  ariaLabel: string;
  className?: string;
  align?: "center" | "left";
}

export function CustomSelect({ value, options, onChange, ariaLabel, className = "", align = "center" }: CustomSelectProps) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ left: number; top: number; width: number; maxHeight: number } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const listId = useId();
  const selectedIndex = Math.max(0, options.findIndex((option) => option.value === value));
  const selected = options[selectedIndex];

  const measure = () => {
    const rect = trigger.current?.getBoundingClientRect();
    if (!rect) return;
    const maxHeight = Math.min(300, window.innerHeight - 24);
    const menuHeight = Math.min(maxHeight, options.length * 38 + 10);
    const openUp = window.innerHeight - rect.bottom < menuHeight + 12 && rect.top > menuHeight + 12;
    setPosition({
      left: Math.max(8, Math.min(rect.left, window.innerWidth - rect.width - 8)),
      top: openUp ? rect.top - menuHeight - 1 : rect.bottom + 1,
      width: rect.width,
      maxHeight,
    });
  };

  function showMenu(focusSelected: boolean) {
    measure();
    setOpen(true);
    if (focusSelected) requestAnimationFrame(() => optionRefs.current[selectedIndex]?.focus());
  }

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!root.current?.contains(target) && !menu.current?.contains(target)) setOpen(false);
    };
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target as Node;
      if (!root.current?.contains(target) && !menu.current?.contains(target)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setOpen(false); trigger.current?.focus(); }
    };
    const onLayout = () => measure();
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onLayout);
    window.addEventListener("scroll", onLayout, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onLayout);
      window.removeEventListener("scroll", onLayout, true);
    };
  }, [open, options.length]);

  function onOptionKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key === "ArrowDown") { event.preventDefault(); optionRefs.current[(index + 1) % options.length]?.focus(); }
    if (event.key === "ArrowUp") { event.preventDefault(); optionRefs.current[(index - 1 + options.length) % options.length]?.focus(); }
    if (event.key === "Home") { event.preventDefault(); optionRefs.current[0]?.focus(); }
    if (event.key === "End") { event.preventDefault(); optionRefs.current[options.length - 1]?.focus(); }
  }

  return (
    <div className={`custom-select ${className}`} ref={root}>
      <button
        ref={trigger}
        type="button"
        className={`custom-select-trigger ${align === "left" ? "align-left" : ""}`}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => open ? setOpen(false) : showMenu(true)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            showMenu(true);
          }
        }}
      >
        <span title={selected?.label}>{selected?.label ?? "Select…"}</span>
        <svg aria-hidden="true" viewBox="0 0 12 12"><path d="m3 4.5 3 3 3-3" /></svg>
      </button>
      {open && position && createPortal(
        <div ref={menu} id={listId} role="listbox" aria-label={ariaLabel} className="custom-select-menu" style={{ left: position.left, top: position.top, width: position.width, maxHeight: position.maxHeight }}>
          {options.map((option, index) => <button
            key={`${option.value}-${index}`}
            ref={(element) => { optionRefs.current[index] = element; }}
            type="button"
            role="option"
            aria-selected={option.value === value}
            className={option.value === value ? "is-selected" : ""}
            onKeyDown={(event) => onOptionKeyDown(event, index)}
            onClick={() => { onChange(option.value); setOpen(false); trigger.current?.focus(); }}
          >{option.label}</button>)}
        </div>,
        document.body,
      )}
    </div>
  );
}
