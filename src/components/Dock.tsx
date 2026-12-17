import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';

interface DockProps {
  /** Floating buttons shown just above the panel (they move with it). */
  fabs?: ReactNode;
  /** Height (px) of the panel left visible when it is pulled down. */
  peek: number;
  children: ReactNode;
}

/** Pixels the finger must move before a press counts as a drag rather than a tap. */
const TAP_SLOP_PX = 6;
/** A flick faster than this (px per ms) decides the direction regardless of distance. */
const FLICK_SPEED = 0.4;

/**
 * Bottom panel that can be dragged down to show more map, like Google Maps.
 * Drag or flick the handle; tap it (or press Enter/Space) to toggle. On wide
 * screens the panel is a fixed side panel and is not draggable.
 */
export function Dock({ fabs, peek, children }: DockProps) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  const [collapsed, setCollapsed] = useState(false);
  const [dragDy, setDragDy] = useState<number | null>(null);
  const press = useRef<{ y: number; t: number } | null>(null);
  const wide = useMediaQuery('(min-width: 900px)');

  // Track the panel's height as its content changes.
  useEffect(() => {
    const el = sheetRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setHeight(el.offsetHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const maxOffset = wide ? 0 : Math.max(0, height - peek);
  const base = collapsed && !wide ? maxOffset : 0;
  const offset = Math.min(maxOffset, Math.max(0, base + (dragDy ?? 0)));

  const onPointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    press.current = { y: e.clientY, t: performance.now() };
    setDragDy(0);
  };

  const onPointerMove = (e: PointerEvent<HTMLButtonElement>) => {
    if (press.current) setDragDy(e.clientY - press.current.y);
  };

  const onPointerUp = (e: PointerEvent<HTMLButtonElement>) => {
    const start = press.current;
    press.current = null;
    setDragDy(null);
    if (!start) return;
    const dy = e.clientY - start.y;
    if (Math.abs(dy) < TAP_SLOP_PX) return; // a tap: handled by onClick
    const speed = dy / Math.max(1, performance.now() - start.t);
    if (speed > FLICK_SPEED) setCollapsed(true);
    else if (speed < -FLICK_SPEED) setCollapsed(false);
    else setCollapsed(base + dy > maxOffset / 2);
  };

  const onPointerCancel = () => {
    press.current = null;
    setDragDy(null);
  };

  // onClick also fires after a drag; only treat it as a toggle when the pointer barely moved.
  const lastDragDistance = useRef(0);
  if (dragDy !== null) lastDragDistance.current = Math.abs(dragDy);
  const onClick = () => {
    if (lastDragDistance.current >= TAP_SLOP_PX) {
      lastDragDistance.current = 0;
      return;
    }
    setCollapsed((c) => !c);
  };

  return (
    <div
      className={`dock${dragDy !== null ? ' dock--dragging' : ''}`}
      style={offset ? { transform: `translateY(${offset}px)` } : undefined}
    >
      {fabs}
      <div className="sheet-wrap" ref={sheetRef}>
        {!wide && maxOffset > 0 && (
          <button
            className="sheet-handle"
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Show the full panel' : 'Pull the panel down to see more map'}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerCancel}
            onClick={onClick}
          >
            <span aria-hidden="true" />
          </button>
        )}
        {children}
      </div>
    </div>
  );
}

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const onChange = () => setMatches(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}
