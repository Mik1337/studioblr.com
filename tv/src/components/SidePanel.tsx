import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Drawer } from "vaul";
import { $guideOpen, initClient } from "~/lib/tv-store";
import { useIsMobile } from "~/lib/use-is-mobile";
import Remote from "./Remote";
import remote from "./Remote.module.scss";
import styles from "./SidePanel.module.scss";

export default function SidePanel() {
  const mobile = useIsMobile();
  const [open, setOpen] = useState(false);

  useEffect(initClient, []);

  // The guide takes over from the remote, so the two never stack up.
  useEffect(
    () =>
      $guideOpen.subscribe((guideOpen) => {
        if (guideOpen) setOpen(false);
      }),
    [],
  );

  return mobile ? (
    <MobileMenu open={open} onOpenChange={setOpen} />
  ) : (
    <SideMenu open={open} onOpenChange={setOpen} />
  );
}

type MenuProps = { open: boolean; onOpenChange: (open: boolean) => void };

// Desktop: the remote lies face up on the floor beside the set. Picking it
// up brings it close, upright and full size; Escape or a click on the room
// puts it back down.
function SideMenu({ open, onOpenChange }: MenuProps) {
  const remoteRef = useRef<HTMLDivElement>(null);
  const pickUpRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    remoteRef.current?.querySelector<HTMLElement>("[role=listbox]")?.focus({
      preventScroll: true,
    });
    const putDown = () => {
      const hadFocus = remoteRef.current?.contains(document.activeElement);
      onOpenChange(false);
      // The pick-up button is hidden until this render lands.
      if (hadFocus) {
        requestAnimationFrame(() =>
          pickUpRef.current?.focus({ preventScroll: true }),
        );
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") putDown();
    };
    // Only a click on the room itself; the set's own controls stay usable
    // with the remote in hand.
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Element;
      if (remoteRef.current?.contains(target)) return;
      if (target.closest("button, a, input, [role=slider], video")) return;
      putDown();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open, onOpenChange]);

  return (
    <div className={styles.desk} data-held={open || undefined}>
      <div ref={remoteRef} className={styles.deskRemote}>
        <div className={styles.deskInner} inert={!open}>
          <Remote />
        </div>
        <button
          ref={pickUpRef}
          type="button"
          className={styles.pickUp}
          aria-label="Pick up the remote"
          aria-expanded={open}
          title="Pick up the remote"
          hidden={open}
          onPointerDown={(event) => {
            if (event.button === 0) onOpenChange(true);
          }}
          onClick={(event) => {
            if (event.detail === 0) onOpenChange(true);
          }}
        />
      </div>
    </div>
  );
}

type Snaps = { peek: string; full: string };

// Mobile: the remote lives in a sheet that never closes. At rest its top,
// down to the LCD's title bar, sits above the bottom edge; drag or tap it up
// for the whole thing.
function MobileMenu({ open, onOpenChange }: MenuProps) {
  const innerRef = useRef<HTMLDivElement>(null);
  const pressRef = useRef<{ x: number; y: number } | null>(null);
  const [snaps, setSnaps] = useState<Snaps | null>(null);

  useLayoutEffect(() => {
    const inner = innerRef.current;
    if (!inner) return;
    const measure = () => {
      const box = inner.getBoundingClientRect();
      const bar = inner.querySelector(`.${remote.screenBar}`)?.getBoundingClientRect();
      const panel = inner.querySelector(`.${styles.panel}`);
      const safe = panel ? parseFloat(getComputedStyle(panel).paddingBottom) || 0 : 0;
      const peek = Math.round((bar ? bar.bottom - box.top : box.height * 0.2) + safe);
      const full = Math.round(box.height);
      document.documentElement.style.setProperty("--remote-peek", `${peek}px`);
      setSnaps((prev) =>
        prev?.peek === `${peek}px` && prev.full === `${full}px`
          ? prev
          : { peek: `${peek}px`, full: `${full}px` },
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(inner);
    return () => {
      observer.disconnect();
      document.documentElement.style.removeProperty("--remote-peek");
    };
  }, []);

  const active = snaps ? (open ? snaps.full : snaps.peek) : null;

  return (
    <Drawer.Root
      open
      modal={false}
      dismissible={false}
      snapPoints={snaps ? [snaps.peek, snaps.full] : undefined}
      activeSnapPoint={active}
      setActiveSnapPoint={(point) => onOpenChange(!!snaps && point === snaps.full)}
    >
      <Drawer.Portal>
        <div
          className={styles.overlay}
          data-open={open || undefined}
          aria-hidden="true"
          onClick={() => onOpenChange(false)}
        />
        <Drawer.Content
          className={styles.sheet}
          aria-describedby={undefined}
          onEscapeKeyDown={(event) => {
            event.preventDefault();
            onOpenChange(false);
          }}
        >
          <div ref={innerRef} className={styles.sheetInner}>
            <Drawer.Title className="visually-hidden">Remote</Drawer.Title>
            <div className={styles.panel} inert={!open}>
              <Remote />
            </div>
            {/* At rest the whole peek is one target; a drag still moves the sheet. */}
            <button
              type="button"
              className={styles.raise}
              aria-label="Remote"
              aria-expanded={false}
              hidden={open}
              onPointerDown={(event) => {
                pressRef.current = { x: event.clientX, y: event.clientY };
              }}
              onClick={(event) => {
                const press = pressRef.current;
                pressRef.current = null;
                if (
                  press &&
                  Math.hypot(event.clientX - press.x, event.clientY - press.y) > 6
                ) {
                  return;
                }
                onOpenChange(true);
              }}
            />
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
