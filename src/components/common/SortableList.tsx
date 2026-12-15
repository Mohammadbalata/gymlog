import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';

/** Props to spread on the drag handle of an item. */
export interface DragHandleProps {
  onPointerDown: (e: PointerEvent<HTMLElement>) => void;
  onKeyDown: (e: KeyboardEvent<HTMLElement>) => void;
  style: CSSProperties;
  'aria-roledescription': string;
}

interface Props<T> {
  items: T[];
  getId: (item: T) => string;
  /** Called with every id in the new order, only when the order actually changed. */
  onReorder: (orderedIds: string[]) => Promise<void> | void;
  renderItem: (item: T, index: number, handle: DragHandleProps, dragging: boolean) => ReactNode;
  as?: 'ol' | 'div';
  className?: string;
}

interface Drag {
  from: number;
  to: number;
  dy: number;
  /** Height of the dragged item plus the gap after it: how far the others move aside. */
  shift: number;
}

const EDGE = 80; // px from the viewport edge where auto-scroll starts
const BOTTOM_EDGE = 140; // the bottom nav covers part of the screen
const MAX_SPEED = 14; // px per frame

/**
 * Vertical list sorted by dragging each item's handle (touch, mouse or pen). The handle
 * also moves its item with the up/down arrow keys. The new order shows at once and is
 * kept until `items` arrive in a new order from the database.
 */
export function SortableList<T>({ items, getId, onReorder, renderItem, as = 'div', className }: Props<T>) {
  const [pending, setPending] = useState<string[] | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const nodes = useRef(new Map<string, HTMLElement>());
  const cleanup = useRef<(() => void) | null>(null);

  const idsKey = items.map(getId).join('|');
  useEffect(() => setPending(null), [idsKey]);
  useEffect(() => () => cleanup.current?.(), []);

  const byId = new Map(items.map((it) => [getId(it), it]));
  const shown =
    pending && pending.length === items.length && pending.every((id) => byId.has(id))
      ? pending.map((id) => byId.get(id)!)
      : items;
  const ids = shown.map(getId);

  const commit = (next: string[]) => {
    if (next.join('|') === ids.join('|')) return;
    setPending(next);
    Promise.resolve(onReorder(next)).catch(() => setPending(null));
  };

  const move = (from: number, to: number) => {
    const next = [...ids];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved!);
    commit(next);
  };

  const startDrag = (index: number, e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0 || drag) return;
    e.preventDefault();
    const rects = ids.map((id) => nodes.current.get(id)!.getBoundingClientRect());
    const startScroll = window.scrollY;
    // Positions in page coordinates, so scrolling while dragging keeps them valid.
    const tops = rects.map((r) => r.top + startScroll);
    const heights = rects.map((r) => r.height);
    const gap = rects.length > 1 ? Math.max(0, rects[1]!.top - rects[0]!.bottom) : 0;
    const startY = e.clientY;
    let clientY = e.clientY;
    let frame = 0;

    const update = () => {
      const dy = clientY - startY + (window.scrollY - startScroll);
      // Moving up, the item's top edge decides; moving down, its bottom edge. With cards of
      // very different heights this swaps as soon as the item passes a neighbour's middle.
      const top = tops[index]! + dy;
      const bottom = top + heights[index]!;
      const mid = (i: number) => tops[i]! + heights[i]! / 2;
      let to = index;
      for (let i = index - 1; i >= 0 && top < mid(i); i--) to = i;
      for (let i = index + 1; i < tops.length && bottom > mid(i); i++) to = i;
      setDrag({ from: index, to, dy, shift: heights[index]! + gap });
      return to;
    };

    const tick = () => {
      const speed =
        clientY < EDGE
          ? -MAX_SPEED * (1 - clientY / EDGE)
          : clientY > window.innerHeight - BOTTOM_EDGE
            ? MAX_SPEED * (1 - (window.innerHeight - clientY) / BOTTOM_EDGE)
            : 0;
      if (speed) {
        window.scrollBy(0, speed);
        update();
      }
      frame = requestAnimationFrame(tick);
    };

    const onMove = (ev: globalThis.PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      clientY = ev.clientY;
      update();
    };
    const finish = (ev: globalThis.PointerEvent, drop: boolean) => {
      if (ev.pointerId !== e.pointerId) return;
      clientY = ev.clientY;
      const to = update();
      cleanup.current?.();
      setDrag(null);
      if (drop && to !== index) move(index, to);
    };
    const onUp = (ev: globalThis.PointerEvent) => finish(ev, true);
    const onCancel = (ev: globalThis.PointerEvent) => finish(ev, false);

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    const prevSelect = document.body.style.userSelect;
    document.body.style.userSelect = 'none';
    frame = requestAnimationFrame(tick);
    cleanup.current = () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      document.body.style.userSelect = prevSelect;
      cleanup.current = null;
    };
    navigator.vibrate?.(10);
    setDrag({ from: index, to: index, dy: 0, shift: heights[index]! + gap });
  };

  const latest = useRef({ ids, startDrag, onKey: (_i: number, _e: KeyboardEvent<HTMLElement>) => {} });
  const handles = useRef(new Map<string, { idle: DragHandleProps; active: DragHandleProps }>());
  const handleFor = (id: string, dragging: boolean) => {
    let h = handles.current.get(id);
    if (!h) {
      const base = {
        onPointerDown: (e: PointerEvent<HTMLElement>) => {
          const i = latest.current.ids.indexOf(id);
          if (i >= 0) latest.current.startDrag(i, e);
        },
        onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
          const i = latest.current.ids.indexOf(id);
          if (i >= 0) latest.current.onKey(i, e);
        },
        'aria-roledescription': 'مقبض سحب',
      };
      h = {
        idle: { ...base, style: { touchAction: 'none', cursor: 'grab' } },
        active: { ...base, style: { touchAction: 'none', cursor: 'grabbing' } },
      };
      handles.current.set(id, h);
    }
    return dragging ? h.active : h.idle;
  };

  const onKey = (index: number, e: KeyboardEvent<HTMLElement>) => {
    const to = e.key === 'ArrowUp' ? index - 1 : e.key === 'ArrowDown' ? index + 1 : -1;
    if (to < 0 || to >= ids.length) return;
    e.preventDefault();
    move(index, to);
    // Keep focus on the moved item's handle after it re-renders in its new place.
    const id = ids[index]!;
    requestAnimationFrame(() => nodes.current.get(id)?.querySelector<HTMLElement>('[data-drag-handle]')?.focus());
  };

  latest.current = { ids, startDrag, onKey };

  const styleFor = (i: number): CSSProperties | undefined => {
    if (!drag) return undefined;
    if (i === drag.from)
      return { transform: `translateY(${drag.dy}px)`, position: 'relative', zIndex: 20, transition: 'none' };
    let y = 0;
    if (drag.from < drag.to && i > drag.from && i <= drag.to) y = -drag.shift;
    if (drag.to < drag.from && i >= drag.to && i < drag.from) y = drag.shift;
    return { transform: `translateY(${y}px)`, transition: 'transform 150ms ease' };
  };

  const Tag = as;
  const ItemTag = as === 'ol' ? 'li' : 'div';
  return (
    <Tag className={className}>
      {shown.map((item, i) => {
        const id = getId(item);
        const dragging = drag?.from === i;
        return (
          <ItemTag
            key={id}
            ref={(el: HTMLElement | null) => {
              if (el) nodes.current.set(id, el);
              else nodes.current.delete(id);
            }}
            style={styleFor(i)}
            className={dragging ? 'drop-shadow-2xl' : undefined}
          >
            {renderItem(item, i, handleFor(id, dragging), dragging)}
          </ItemTag>
        );
      })}
    </Tag>
  );
}
