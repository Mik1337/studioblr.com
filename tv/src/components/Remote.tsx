import {
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { useStore } from "@nanostores/react";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Globe,
  Maximize,
  Power,
  Tv,
  Volume2,
  VolumeX,
} from "lucide-react";
import { countryFlag, countryName } from "~/lib/channels";
import { channelNumber, useTv } from "~/lib/tv-context";
import {
  $muted,
  $power,
  $hd,
  changeVolume,
  setGuideOpen,
  toggleFullscreen,
  toggleMute,
  togglePower,
  toggleHd,
  wheelTick,
} from "~/lib/tv-store";
import remote from "./Remote.module.scss";
import styles from "./SidePanel.module.scss";

const REPEAT_DELAY_MS = 380;
const REPEAT_EVERY_MS = 90;
const VISIBLE_ROWS = 5;
// Degrees of travel around the wheel per row, and how far a finger may
// wander before a press becomes a scroll.
const STEP_DEG = 22;
const TAP_SLOP_DEG = 8;
const WHEEL_STEP_PX = 30;

type Mode = "countries" | "stations";
type Section = "up" | "down" | "left" | "right";
type Row = {
  id: string;
  label: string;
  lead?: string;
  meta?: string;
  playing?: boolean;
  more?: boolean;
};

// Angle from atan2 in screen space: 0 is right, 90 is down.
function sectionAt(angle: number): Section {
  if (angle >= -135 && angle < -45) return "up";
  if (angle >= -45 && angle < 45) return "right";
  if (angle >= 45 && angle < 135) return "down";
  return "left";
}

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

type PressButtonProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "onClick" | "type"
> & {
  onPress: () => void;
  /** Keep pressing while held, like a hardware volume key. */
  repeat?: boolean;
  onHeldChange?: (held: boolean) => void;
};

// Acts the moment a key goes down rather than on release. Keyboard and
// assistive tech arrive as a click with no pointer behind it (detail 0).
function PressButton({
  onPress,
  repeat = false,
  onHeldChange,
  disabled,
  ...rest
}: PressButtonProps) {
  const timers = useRef<{ delay?: number; repeat?: number }>({});
  const clear = () => {
    clearTimeout(timers.current.delay);
    clearInterval(timers.current.repeat);
  };
  const release = () => {
    clear();
    onHeldChange?.(false);
  };
  useEffect(() => clear, []);

  return (
    <button
      {...rest}
      type="button"
      disabled={disabled}
      onPointerDown={(event) => {
        if (event.button !== 0 || disabled) return;
        event.stopPropagation();
        clear();
        onHeldChange?.(true);
        onPress();
        if (!repeat) return;
        timers.current.delay = window.setTimeout(() => {
          timers.current.repeat = window.setInterval(onPress, REPEAT_EVERY_MS);
        }, REPEAT_DELAY_MS);
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onPointerLeave={release}
      onClick={(event) => {
        if (event.detail === 0) onPress();
      }}
      onContextMenu={(event) => event.preventDefault()}
    />
  );
}

export default function Remote() {
  const {
    channel,
    lineup,
    country,
    catalog,
    stations,
    browsing: highlight,
    browse,
    highlight: moveHighlight,
    selectCountry,
    tune,
  } = useTv();
  const power = useStore($power);
  const hd = useStore($hd);
  const muted = useStore($muted);
  const number = channelNumber(channel, lineup);

  const mode: Mode = highlight.view === "countries" ? "countries" : "stations";
  const [tilt, setTilt] = useState<Section | null>(null);
  const [volumeHeld, setVolumeHeld] = useState<"up" | "down" | null>(null);
  const cursorRef = useRef(0);
  const lengthRef = useRef(0);
  const irRef = useRef<HTMLSpanElement>(null);
  const padRef = useRef<HTMLDivElement>(null);
  const screenRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    id: number;
    last: number;
    acc: number;
    moved: number;
    section: Section;
    held: boolean;
    timer?: number;
  } | null>(null);
  const typeahead = useRef({ text: "", at: 0 });
  const rowId = useId();

  const list = stations.state === "ready" ? stations.channels : [];
  const countryIndex = catalog.findIndex((c) => c.code === country);

  const rows: Row[] =
    mode === "countries"
      ? catalog.map((c) => ({
          id: c.code,
          label: c.name,
          lead: c.flag,
          meta: String(c.channels),
          playing: c.code === channel?.country,
          more: true,
        }))
      : list.map((s) => ({
          id: s.id,
          label: s.name,
          playing: s.id === channel?.id,
        }));
  lengthRef.current = rows.length;
  const rowsRef = useRef(rows);
  rowsRef.current = rows;

  // The highlight is shared with the TV Guide. Without one, the list sits
  // on whatever is on air.
  const highlighted = highlight.id
    ? rows.findIndex((row) => row.id === highlight.id)
    : -1;
  const onAir =
    mode === "countries"
      ? countryIndex
      : list.findIndex((c) => c.id === channel?.id);
  const cursor = highlighted >= 0 ? highlighted : Math.max(0, onAir);
  cursorRef.current = cursor;

  const setCursor = (index: number) => {
    cursorRef.current = index;
    moveHighlight(rowsRef.current[index]?.id ?? null);
  };

  // The infrared window glows for a beat with every key, as the real
  // thing does under a phone camera.
  const blink = () =>
    irRef.current?.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 220,
      easing: "ease-out",
    });
  const send = (action: () => void) => () => {
    blink();
    action();
  };

  const moveTo = (index: number) => {
    const next = clamp(index, 0, Math.max(0, lengthRef.current - 1));
    if (next === cursorRef.current) return;
    setCursor(next);
    wheelTick();
  };
  const move = (delta: number) => moveTo(cursorRef.current + delta);

  const select = (index = cursorRef.current) => {
    blink();
    if (mode === "countries") {
      const picked = catalog[index];
      if (!picked) return;
      browse("channels");
      if (picked.code !== country) void selectCountry(picked.code);
      return;
    }
    const picked = list[index];
    if (picked) tune(picked);
  };

  const showCountries = () => {
    blink();
    if (mode !== "countries") browse("countries");
  };

  const showStations = () => {
    blink();
    if (mode !== "stations") browse("channels");
  };

  // The wheel's four edges are a d-pad over the list.
  const press = (section: Section) => {
    if (section === "left") return showCountries();
    if (section === "right") return select();
    blink();
    move(section === "up" ? -1 : 1);
  };

  // Mouse wheels and trackpads scroll the list too.
  const scrollRef = useRef({ move, acc: 0 });
  scrollRef.current.move = move;
  useEffect(() => {
    const targets = [padRef.current, screenRef.current].filter(Boolean) as HTMLElement[];
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const state = scrollRef.current;
      state.acc += event.deltaY;
      while (state.acc >= WHEEL_STEP_PX) {
        state.move(1);
        state.acc -= WHEEL_STEP_PX;
      }
      while (state.acc <= -WHEEL_STEP_PX) {
        state.move(-1);
        state.acc += WHEEL_STEP_PX;
      }
    };
    targets.forEach((el) => el.addEventListener("wheel", onWheel, { passive: false }));
    return () => targets.forEach((el) => el.removeEventListener("wheel", onWheel));
  }, []);

  const angleOf = (event: PointerEvent) => {
    const box = padRef.current!.getBoundingClientRect();
    return (
      (Math.atan2(
        event.clientY - (box.top + box.height / 2),
        event.clientX - (box.left + box.width / 2),
      ) *
        180) /
      Math.PI
    );
  };

  const endDrag = () => {
    if (drag.current) {
      clearTimeout(drag.current.timer);
      clearInterval(drag.current.timer);
    }
    drag.current = null;
    setTilt(null);
  };
  useEffect(() => endDrag, []);

  // Circling the ring scrolls, a row per detent; a press that doesn't
  // travel is a click on that edge of the wheel. Holding up or down keeps
  // stepping through the list.
  const wheelHandlers = {
    onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return;
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // The pointer is already gone; scrolling simply ends at the edge.
      }
      const angle = angleOf(event);
      const section = sectionAt(angle);
      const state: NonNullable<typeof drag.current> = {
        id: event.pointerId,
        last: angle,
        acc: 0,
        moved: 0,
        section,
        held: false,
      };
      if (section === "up" || section === "down") {
        state.timer = window.setTimeout(() => {
          state.held = true;
          press(section);
          state.timer = window.setInterval(() => press(section), REPEAT_EVERY_MS);
        }, REPEAT_DELAY_MS);
      }
      drag.current = state;
      setTilt(section);
    },
    onPointerMove: (event: PointerEvent<HTMLDivElement>) => {
      const state = drag.current;
      if (!state || event.pointerId !== state.id) return;
      const angle = angleOf(event);
      let delta = angle - state.last;
      if (delta > 180) delta -= 360;
      if (delta < -180) delta += 360;
      state.last = angle;
      state.moved += Math.abs(delta);
      state.acc += delta;
      if (state.moved > TAP_SLOP_DEG && !state.held) {
        clearTimeout(state.timer);
        setTilt(null);
      }
      if (state.held) return;
      while (state.acc >= STEP_DEG) {
        move(1);
        state.acc -= STEP_DEG;
      }
      while (state.acc <= -STEP_DEG) {
        move(-1);
        state.acc += STEP_DEG;
      }
    },
    onPointerUp: (event: PointerEvent<HTMLDivElement>) => {
      const state = drag.current;
      if (!state || event.pointerId !== state.id) return;
      endDrag();
      if (!state.held && state.moved <= TAP_SLOP_DEG) press(state.section);
    },
    onPointerCancel: endDrag,
  };

  const onScreenKey = (event: KeyboardEvent<HTMLDivElement>) => {
    switch (event.key) {
      case "ArrowDown":
        move(1);
        break;
      case "ArrowUp":
        move(-1);
        break;
      case "PageDown":
        move(VISIBLE_ROWS);
        break;
      case "PageUp":
        move(-VISIBLE_ROWS);
        break;
      case "Home":
        moveTo(0);
        break;
      case "End":
        moveTo(rows.length - 1);
        break;
      case "Enter":
      case " ":
      case "ArrowRight":
        select();
        break;
      case "ArrowLeft":
      case "Backspace":
        showCountries();
        break;
      default: {
        if (event.key.length !== 1 || event.metaKey || event.ctrlKey) return;
        // Type a few letters to jump, as in any long list.
        const now = performance.now();
        const ta = typeahead.current;
        ta.text = (now - ta.at > 700 ? "" : ta.text) + event.key.toLowerCase();
        ta.at = now;
        const found = rows.findIndex((row) => row.label.toLowerCase().startsWith(ta.text));
        if (found >= 0) moveTo(found);
      }
    }
    event.preventDefault();
  };

  const start = clamp(cursor - 2, 0, Math.max(0, rows.length - VISIBLE_ROWS));
  const visible = rows.slice(start, start + VISIBLE_ROWS);
  const title =
    mode === "countries"
      ? "Countries"
      : country
        ? `${countryFlag(country)} ${countryName(country)}`
        : "Stations";
  const status =
    mode === "stations" && stations.state === "loading"
      ? "Scanning…"
      : mode === "stations" && stations.state === "error"
        ? stations.message
        : rows.length === 0
          ? catalog.length === 0
            ? "Finding stations…"
            : "No stations here."
          : null;

  return (
    <section className={styles.section} aria-labelledby="remote-title">
      <h2 id="remote-title" className="visually-hidden">
        Remote
      </h2>

      <div className={remote.body}>
        <div className={remote.top}>
          <span className={remote.ir} aria-hidden="true">
            <span ref={irRef} className={remote.irGlow} />
          </span>
          <div className={remote.topKeys}>
            <PressButton
              className={remote.hd}
              data-on={hd || undefined}
              aria-label="HD picture"
              aria-pressed={hd}
              title={hd ? "Back to the tube" : "HD picture"}
              onPress={send(toggleHd)}
            >
              HD
            </PressButton>
            <PressButton
              className={remote.power}
              data-on={power || undefined}
              aria-label={power ? "Power off" : "Power on"}
              aria-pressed={power}
              onPress={send(togglePower)}
            >
              <Power aria-hidden="true" />
            </PressButton>
          </div>
        </div>

        <div className={remote.screen} data-on={power || undefined}>
          <p className={remote.screenBar}>
            <span className={remote.screenTitle}>{title}</span>
            <span className={remote.screenChannel}>
              {!power
                ? "OFF"
                : number
                  ? `CH ${String(number).padStart(2, "0")}`
                  : ""}
            </span>
          </p>
          <div
            ref={screenRef}
            className={remote.list}
            role="listbox"
            tabIndex={0}
            data-vaul-no-drag=""
            aria-label={mode === "countries" ? "Countries" : "Stations"}
            aria-activedescendant={rows.length ? `${rowId}-${cursor}` : undefined}
            onKeyDown={onScreenKey}
          >
            {status ? (
              <p className={remote.status}>{status}</p>
            ) : (
              visible.map((row, i) => {
                const index = start + i;
                return (
                  <div
                    key={row.id}
                    id={`${rowId}-${index}`}
                    role="option"
                    aria-selected={index === cursor}
                    className={remote.row}
                    onClick={() => {
                      setCursor(index);
                      select(index);
                    }}
                  >
                    {row.lead && <span className={remote.rowLead}>{row.lead}</span>}
                    <span className={remote.rowLabel}>{row.label}</span>
                    {row.playing && (
                      <span className={remote.rowPlaying} aria-label="Playing">
                        ▶
                      </span>
                    )}
                    {row.meta && <span className={remote.rowMeta}>{row.meta}</span>}
                    {row.more && (
                      <ChevronRight className={remote.rowMore} aria-hidden="true" />
                    )}
                  </div>
                );
              })
            )}
            {rows.length > VISIBLE_ROWS && (
              <span className={remote.scrollbar} aria-hidden="true">
                <span
                  className={remote.thumb}
                  style={{
                    height: `${Math.max(8, (VISIBLE_ROWS / rows.length) * 100)}%`,
                    top: `${(start / rows.length) * 100}%`,
                  }}
                />
              </span>
            )}
          </div>
          <p className={remote.screenBar} aria-live="polite">
            <span className={remote.screenTitle}>
              {power ? (channel ? `▶ ${channel.name}` : "Tuning…") : "Standby"}
            </span>
          </p>
        </div>

        <div className={remote.wheelArea}>
          <PressButton
            className={remote.listKey}
            data-side="left"
            data-active={mode === "countries" || undefined}
            aria-label="Countries"
            aria-pressed={mode === "countries"}
            title="Countries"
            onPress={showCountries}
          >
            <Globe aria-hidden="true" />
          </PressButton>
          <PressButton
            className={remote.listKey}
            data-side="right"
            data-active={mode === "stations" || undefined}
            aria-label="Channels"
            aria-pressed={mode === "stations"}
            title="Channels"
            onPress={showStations}
          >
            <Tv aria-hidden="true" />
          </PressButton>
          <PressButton
            className={remote.guideKey}
            aria-label="TV Guide"
            title="TV Guide"
            onPress={send(() => setGuideOpen(true))}
          >
            Guide
          </PressButton>

          <div
            ref={padRef}
            className={remote.pad}
            data-pressed={tilt ?? undefined}
            role="group"
            aria-label="Click wheel"
            data-vaul-no-drag=""
            {...wheelHandlers}
          >
            <button
              type="button"
              className={remote.dir}
              data-dir="up"
              aria-label="Up"
              onClick={(e) => e.detail === 0 && press("up")}
            >
              <ChevronUp aria-hidden="true" />
            </button>
            <button
              type="button"
              className={remote.dir}
              data-dir="left"
              aria-label="Back"
              onClick={(e) => e.detail === 0 && press("left")}
            >
              <ChevronLeft aria-hidden="true" />
            </button>
            <button
              type="button"
              className={remote.dir}
              data-dir="right"
              aria-label={mode === "countries" ? "Open country" : "Tune station"}
              onClick={(e) => e.detail === 0 && press("right")}
            >
              <ChevronRight aria-hidden="true" />
            </button>
            <button
              type="button"
              className={remote.dir}
              data-dir="down"
              aria-label="Down"
              onClick={(e) => e.detail === 0 && press("down")}
            >
              <ChevronDown aria-hidden="true" />
            </button>
            <PressButton
              className={remote.select}
              aria-label={mode === "countries" ? "Open country" : "Tune station"}
              onPress={() => select()}
            />
          </div>
        </div>

        <div className={remote.buttons}>
          <PressButton
            className={remote.round}
            aria-label={muted ? "Unmute" : "Mute"}
            aria-pressed={muted}
            data-active={!muted || undefined}
            onPress={send(toggleMute)}
          >
            {muted ? <VolumeX aria-hidden="true" /> : <Volume2 aria-hidden="true" />}
          </PressButton>
          <PressButton
            className={remote.round}
            aria-label="Full screen"
            title="Full screen"
            data-active=""
            onPress={send(toggleFullscreen)}
          >
            <Maximize aria-hidden="true" />
          </PressButton>
          <div
            className={remote.volume}
            role="group"
            aria-label="Volume"
            data-pressed={volumeHeld ?? undefined}
          >
            <PressButton
              className={remote.volumeHalf}
              aria-label="Volume up"
              repeat
              onPress={send(() => changeVolume(1))}
              onHeldChange={(held) => setVolumeHeld(held ? "up" : null)}
            >
              <span aria-hidden="true">+</span>
            </PressButton>
            <PressButton
              className={remote.volumeHalf}
              aria-label="Volume down"
              repeat
              onPress={send(() => changeVolume(-1))}
              onHeldChange={(held) => setVolumeHeld(held ? "down" : null)}
            >
              <span aria-hidden="true">−</span>
            </PressButton>
          </div>
        </div>

        <p className={remote.badge} aria-hidden="true">
          <span className={remote.stripes} />
          studioblr.com
        </p>
      </div>
    </section>
  );
}
