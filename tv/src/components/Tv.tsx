import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from "react";
import { useStore } from "@nanostores/react";
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Maximize,
  Power,
  Volume,
  Volume1,
  Volume2,
  VolumeX,
} from "lucide-react";
import tvImage from "~/assets/tv.png";
import {
  isHls,
  reportHealth,
  reportWatchMinute,
  type Channel,
} from "~/lib/channels";
import { silence } from "~/lib/crt-sound";
import { channelNumber, useTv } from "~/lib/tv-context";
import {
  $guideOpen,
  $interacted,
  $muted,
  $power,
  $sound,
  $tvSet,
  $volume,
  $volumeTouched,
  VOLUME_STEPS,
  changeVolume,
  initClient,
  registerScreen,
  setGuideOpen,
  toggleFullscreen,
  toggleMute,
  togglePower,
  type TvSetId,
} from "~/lib/tv-store";
import classic from "./ClassicTv.module.scss";
import styles from "./Tv.module.scss";

type PowerState = "idle" | "on" | "off";
type Signal = "tuning" | "ok" | "none";

// Live streams that never start are treated as dead air.
const TUNING_TIMEOUT_MS = 15000;
const OSD_MS = 3500;
const MINUTE_MS = 60_000;

// Barrel strength: how far the content is pulled in at the edges (0 = flat).
const CRT_BULGE = 0.1;
const CRT_MAP_SIZE = 96;

const cx = (...classes: (string | false | undefined)[]) =>
  classes.filter(Boolean).join(" ");

// Builds a displacement map where R/G hold the x/y offset of a barrel warp
// (128 = no shift). The offset is proportional to u * r², so the centre stays
// put and the edges bow out like a curved tube.
function createBulgeMap(w: number, h: number) {
  // One displacement scale serves both axes, so the shorter axis gets a
  // proportionally weaker offset.
  const ax = w >= h ? 1 : w / h;
  const ay = h >= w ? 1 : h / w;
  const canvas = document.createElement("canvas");
  canvas.width = CRT_MAP_SIZE;
  canvas.height = CRT_MAP_SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const data = ctx.createImageData(CRT_MAP_SIZE, CRT_MAP_SIZE);
  for (let y = 0; y < CRT_MAP_SIZE; y++) {
    for (let x = 0; x < CRT_MAP_SIZE; x++) {
      const ux = ((x + 0.5) / CRT_MAP_SIZE) * 2 - 1;
      const uy = ((y + 0.5) / CRT_MAP_SIZE) * 2 - 1;
      const r2 = ux * ux + uy * uy;
      const i = (y * CRT_MAP_SIZE + x) * 4;
      data.data[i] = 255 * (0.5 + 0.25 * ax * ux * r2);
      data.data[i + 1] = 255 * (0.5 + 0.25 * ay * uy * r2);
      data.data[i + 2] = 128;
      data.data[i + 3] = 255;
    }
  }
  ctx.putImageData(data, 0, 0);
  return canvas.toDataURL();
}

function CrtScreen({
  children,
  powerState,
}: {
  children: ReactNode;
  powerState: PowerState;
}) {
  const id = `crt-${useId().replace(/:/g, "")}`;
  const ref = useRef<HTMLDivElement>(null);
  const [size] = useState({ w: 0, h: 0 });

  // Rebuilt only when the screen's aspect ratio changes.
  const aspect = size.h > 0 ? Math.round((size.w / size.h) * 100) / 100 : 0;
  const map = useMemo(
    () => (aspect > 0 ? createBulgeMap(aspect, 1) : null),
    [aspect],
  );
  const ready = map !== null && size.w > 0 && size.h > 0;

  return (
    <div
      ref={registerScreen}
      className={styles.crt}
      onDoubleClick={toggleFullscreen}
    >
      {ready && (
        <svg
          width="0"
          height="0"
          className={styles.filterDefs}
          aria-hidden="true"
          focusable="false"
        >
          <filter
            id={id}
            x="0"
            y="0"
            width="1"
            height="1"
            colorInterpolationFilters="sRGB"
          >
            <feImage
              href={map}
              x="0"
              y="0"
              width={size.w}
              height={size.h}
              preserveAspectRatio="none"
              result="map"
            />
            <feDisplacementMap
              in="SourceGraphic"
              in2="map"
              scale={2 * CRT_BULGE * Math.max(size.w, size.h)}
              xChannelSelector="R"
              yChannelSelector="G"
            />
          </filter>
        </svg>
      )}

      <div
        className={cx(
          styles.beam,
          powerState === "on" && styles.beamOn,
          powerState === "off" && styles.beamOff,
        )}
      >
        {/* Slight zoom hides the pulled-in corners left by the warp. */}
        <div
          ref={ref}
          className={styles.warp}
          style={ready ? { filter: `url(#${id})` } : undefined}
        >
          {children}
        </div>
      </div>

      <div className={styles.scanlines} />
      <div className={styles.vignette} />
      <div className={styles.glass} />
    </div>
  );
}

type FrameProps = {
  children: ReactNode;
  design: TvSetId;
  onNext: () => void;
  onPrevious: () => void;
  powerState: PowerState;
  onTogglePower: () => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
};

// Every set keeps the screen as the same keyed element, so swapping sets
// never restarts the stream.
export function TvFrame(props: FrameProps) {
  const { children, design, powerState } = props;
  const isPowered = powerState !== "off";
  const ref = useRef<HTMLDivElement>(null);
  const isFlat = design === "flat";
  const isClassic = design === "classic";
  const isTube = !isFlat && !isClassic;

  // A new set slides into place; skipped on first paint and for reduced motion.
  const shownDesign = useRef(design);
  useEffect(() => {
    if (shownDesign.current === design) return;
    shownDesign.current = design;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    ref.current?.animate(
      [
        { opacity: 0, transform: "translateY(2%) scale(0.98)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: 320, easing: "cubic-bezier(0.23, 1, 0.32, 1)" },
    );
  }, [design]);

  return (
    <div
      ref={ref}
      className={isClassic ? classic.tv : styles.tv}
      data-design={design}
      data-on={isPowered || undefined}
    >
      {!isClassic && (
        <div key="cabinet" className={styles.cabinet} aria-hidden="true" />
      )}
      {isTube && (
        <div key="bezel" className={styles.bezel} aria-hidden="true" />
      )}
      <div key="screen" className={isClassic ? classic.screen : styles.screen}>
        <CrtScreen powerState={powerState}>{children}</CrtScreen>
      </div>
      {design === "console" && <ConsoleControls key="console" {...props} />}
      {isFlat && <FlatControls key="flat" {...props} />}
      {isClassic && <ClassicControls key="classic" {...props} />}
      {isFlat && (
        <div key="stand" className={styles.stand} aria-hidden="true" />
      )}
    </div>
  );
}

function PowerButton({ powerState, onTogglePower }: FrameProps) {
  const isPowered = powerState !== "off";
  return (
    <button
      type="button"
      aria-label={isPowered ? "Power off" : "Power on"}
      aria-pressed={isPowered}
      title="Power"
      onClick={onTogglePower}
      className={styles.powerButton}
    >
      <Power className={styles.powerIcon} aria-hidden="true" />
    </button>
  );
}

function MuteKey({
  soundEnabled,
  onToggleSound,
  className,
  iconClassName,
}: Pick<FrameProps, "soundEnabled" | "onToggleSound"> & {
  className: string;
  iconClassName: string;
}) {
  const Icon = soundEnabled ? Volume2 : VolumeX;
  return (
    <button
      type="button"
      aria-label={soundEnabled ? "Mute" : "Unmute"}
      aria-pressed={!soundEnabled}
      title={soundEnabled ? "Mute" : "Unmute"}
      onClick={onToggleSound}
      className={className}
    >
      <Icon className={iconClassName} aria-hidden="true" />
    </button>
  );
}

function ChannelKeys(props: FrameProps) {
  const { powerState, onNext, onPrevious } = props;
  const isPowered = powerState !== "off";
  return (
    <div className={styles.keys}>
      <button
        type="button"
        aria-label="Previous channel"
        title="Channel down"
        disabled={!isPowered}
        onClick={onPrevious}
        className={styles.key}
      >
        <ChevronDown className={styles.keyIcon} />
      </button>
      <button
        type="button"
        aria-label="Next channel"
        title="Channel up"
        disabled={!isPowered}
        onClick={onNext}
        className={styles.key}
      >
        <ChevronUp className={styles.keyIcon} />
      </button>
      <button
        type="button"
        aria-label="Full screen"
        title="Full screen"
        disabled={!isPowered}
        onClick={toggleFullscreen}
        className={styles.key}
      >
        <Maximize className={styles.keyIcon} />
      </button>
      <MuteKey
        {...props}
        className={styles.key}
        iconClassName={styles.keyIcon}
      />
    </div>
  );
}

// Holding a side of the rocker keeps stepping, like a hardware volume key.
const REPEAT_DELAY_MS = 380;
const REPEAT_EVERY_MS = 90;

function VolumeRocker({
  powerState,
  className,
}: {
  powerState: PowerState;
  className?: string;
}) {
  const disabled = powerState === "off";
  const [pressed, setPressed] = useState<"up" | "down" | null>(null);
  const timers = useRef<{ delay?: number; repeat?: number }>({});

  const release = () => {
    clearTimeout(timers.current.delay);
    clearInterval(timers.current.repeat);
    setPressed(null);
  };
  useEffect(() => release, []);

  // Pointers act on press, not release, so the level moves the moment the
  // key goes down. Keyboard and assistive tech arrive as a click with no
  // pointer behind it (detail 0).
  const side = (direction: "up" | "down") => {
    const steps = direction === "up" ? 1 : -1;
    return {
      type: "button" as const,
      disabled,
      "aria-label": direction === "up" ? "Volume up" : "Volume down",
      className: styles.rockerHalf,
      onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
        if (event.button !== 0) return;
        release();
        setPressed(direction);
        changeVolume(steps);
        timers.current.delay = window.setTimeout(() => {
          timers.current.repeat = window.setInterval(
            () => changeVolume(steps),
            REPEAT_EVERY_MS,
          );
        }, REPEAT_DELAY_MS);
      },
      onPointerUp: release,
      onPointerCancel: release,
      onPointerLeave: release,
      onClick: (event: { detail: number }) => {
        if (event.detail === 0) changeVolume(steps);
      },
      onContextMenu: (event: { preventDefault: () => void }) =>
        event.preventDefault(),
    };
  };

  return (
    <div
      role="group"
      aria-label="Volume"
      className={cx(styles.rocker, className)}
      data-pressed={pressed ?? undefined}
    >
      <button {...side("down")}>
        <span aria-hidden="true">−</span>
      </button>
      <button {...side("up")}>
        <span aria-hidden="true">+</span>
      </button>
    </div>
  );
}

// The level, shown on the glass for a moment after each press.
function VolumeHud({ powered }: { powered: boolean }) {
  const volume = useStore($volume);
  const sound = useStore($sound);
  const touched = useStore($volumeTouched);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!touched) return;
    setVisible(true);
    const timeout = setTimeout(() => setVisible(false), 1400);
    return () => clearTimeout(timeout);
  }, [touched, volume]);

  const level = sound ? volume : 0;
  const Icon =
    level === 0
      ? VolumeX
      : level < 0.34
        ? Volume
        : level < 0.67
          ? Volume1
          : Volume2;

  return (
    <div
      className={styles.volumeHud}
      data-visible={(visible && powered) || undefined}
      role="status"
    >
      <span className="visually-hidden">
        {visible &&
          `Volume ${Math.round(level * VOLUME_STEPS)} of ${VOLUME_STEPS}`}
      </span>
      <Icon className={styles.volumeIcon} aria-hidden="true" />
      <span className={styles.volumeTrack} aria-hidden="true">
        <span
          className={styles.volumeFill}
          style={{ transform: `scaleX(${level})` }}
        />
      </span>
    </div>
  );
}

const Plate = () => (
  <p className={styles.plate}>
    <i className={styles.led} aria-hidden="true" />
    tv.studioblr.com
  </p>
);

// Controls along the bottom pedestal, with the Mikasonic badge on the chin.
function ConsoleControls(props: FrameProps) {
  const [isMac, setIsMac] = useState(true);
  useEffect(() => {
    setIsMac(
      /mac|iphone|ipad|ipod/i.test(navigator.platform || navigator.userAgent),
    );
  }, []);
  const shortcut = isMac ? "⌘K" : "Ctrl K";

  return (
    <>
      <div className={styles.topStrip} aria-hidden="true">
        <span>mik's tv &lt;3</span>
        <span>MONITOR / RECEIVER</span>
      </div>
      <div className={styles.crtChin}>
        <p className={styles.mikasonic}>tv.studioblr.com</p>
      </div>
      <div className={styles.bottomPanel}>
        <div className={styles.bottomLeft}>
          <div className={styles.well}>
            <MuteKey
              {...props}
              className={styles.key}
              iconClassName={styles.keyIcon}
            />
            <VolumeRocker
              powerState={props.powerState}
              className={styles.volumeKeys}
            />
          </div>
          <div className={styles.well}>
            <button
              type="button"
              aria-label="Full screen"
              title="Full screen"
              disabled={props.powerState === "off"}
              onClick={toggleFullscreen}
              className={styles.key}
            >
              <Maximize className={styles.keyIcon} />
            </button>
          </div>
        </div>
        <div className={cx(styles.bottomCenter, styles.well)}>
          <button
            type="button"
            aria-label="Previous channel"
            title="Channel down"
            disabled={props.powerState === "off"}
            onClick={props.onPrevious}
            className={styles.key}
          >
            <span className={styles.keyLabel} aria-hidden="true">
              CH −
            </span>
          </button>
          <button
            type="button"
            aria-label="Next channel"
            title="Channel up"
            disabled={props.powerState === "off"}
            onClick={props.onNext}
            className={styles.key}
          >
            <span className={styles.keyLabel} aria-hidden="true">
              CH +
            </span>
          </button>
        </div>
        <div className={styles.bottomRight}>
          <div className={styles.well}>
            <button
              type="button"
              className={styles.guideKey}
              aria-label={`Open TV Guide (${shortcut})`}
              onClick={() => setGuideOpen(true)}
            >
              <span>Guide</span>
              <kbd className={styles.guideKbd}>{shortcut}</kbd>
            </button>
          </div>
          <div className={styles.well}>
            <PowerButton {...props} />
          </div>
        </div>
      </div>
    </>
  );
}

// A flat panel keeps its keys out of sight: a quiet row along the chin's
// right, the name and standby light in the middle.
function FlatControls(props: FrameProps) {
  return (
    <div className={styles.chin}>
      <Plate />
      <div className={styles.chinKeys}>
        <ChannelKeys {...props} />
        <VolumeRocker powerState={props.powerState} />
        <PowerButton {...props} />
      </div>
    </div>
  );
}

function ClassicControls({
  powerState,
  onNext,
  onPrevious,
  onTogglePower,
  soundEnabled,
  onToggleSound,
}: FrameProps) {
  const isPowered = powerState !== "off";
  return (
    <>
      <div className={classic.panel}>
        <p className={classic.brand}>
          BLR
          <br />
          TV
        </p>
        <div className={classic.controls}>
          <button
            type="button"
            aria-label="Previous channel"
            disabled={!isPowered}
            onClick={onPrevious}
            className={cx(classic.button, classic.previous)}
          >
            <ArrowLeft className={classic.arrow} />
          </button>
          <button
            type="button"
            aria-label="Next channel"
            disabled={!isPowered}
            onClick={onNext}
            className={cx(classic.button, classic.next)}
          >
            <ArrowRight className={classic.arrow} />
          </button>
          <MuteKey
            soundEnabled={soundEnabled}
            onToggleSound={onToggleSound}
            className={cx(classic.button, classic.mute)}
            iconClassName={classic.arrow}
          />
        </div>
      </div>
      <VolumeRocker powerState={powerState} className={classic.rocker} />
      <div className={classic.powerSocket}>
        <button
          type="button"
          aria-label={isPowered ? "Power off" : "Power on"}
          aria-pressed={isPowered}
          onClick={onTogglePower}
          className={cx(classic.button, classic.power)}
        >
          <Power
            className={cx(classic.powerIcon, isPowered && classic.powerIconOn)}
          />
        </button>
      </div>
      <img
        className={classic.body}
        src={tvImage}
        width={736}
        height={736}
        alt=""
      />
    </>
  );
}

const NO_SIGNAL_HOLD_MS = 4000;

// Dead air: the caption holds in the centre, then walks the glass and turns
// at the edges, the way older sets kept a still caption from burning in.
function NoSignal() {
  const ref = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const el = ref.current;
    const glass = el?.parentElement;
    if (!el || !glass) return;

    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let hold = 0;
    let x = 0;
    let y = 0;
    let vx = 0;
    let vy = 0;
    let last = 0;
    let started = false;
    let holding = true;

    const bounds = () => {
      const inset = Math.max(
        4,
        Math.min(glass.clientWidth, glass.clientHeight) * 0.03,
      );
      const maxX = Math.max(inset, glass.clientWidth - el.offsetWidth - inset);
      const maxY = Math.max(inset, glass.clientHeight - el.offsetHeight - inset);
      return { inset, maxX, maxY };
    };

    const paint = () => {
      el.style.top = "0";
      el.style.left = "0";
      el.style.transform = `translate(${x}px, ${y}px)`;
    };

    const park = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      el.style.top = "";
      el.style.left = "";
      el.style.transform = "";
    };

    const start = () => {
      if (reduce.matches) {
        park();
        return;
      }
      if (holding) {
        park();
        return;
      }
      const { inset, maxX, maxY } = bounds();
      if (!started) {
        x = (glass.clientWidth - el.offsetWidth) / 2;
        y = (glass.clientHeight - el.offsetHeight) / 2;
        x = Math.min(Math.max(inset, x), maxX);
        y = Math.min(Math.max(inset, y), maxY);
        const speed = Math.max(
          26,
          Math.min(glass.clientWidth, glass.clientHeight) * 0.16,
        );
        vx = speed * 0.9;
        vy = speed * 0.68;
        started = true;
      } else {
        x = Math.min(Math.max(inset, x), maxX);
        y = Math.min(Math.max(inset, y), maxY);
      }
      paint();
      if (!frame) {
        last = performance.now();
        frame = requestAnimationFrame(tick);
      }
    };

    const tick = (now: number) => {
      const dt = Math.min(0.048, (now - last) / 1000);
      last = now;
      const { inset, maxX, maxY } = bounds();
      x += vx * dt;
      y += vy * dt;
      if (x <= inset) {
        x = inset;
        vx = Math.abs(vx);
      } else if (x >= maxX) {
        x = maxX;
        vx = -Math.abs(vx);
      }
      if (y <= inset) {
        y = inset;
        vy = Math.abs(vy);
      } else if (y >= maxY) {
        y = maxY;
        vy = -Math.abs(vy);
      }
      paint();
      frame = requestAnimationFrame(tick);
    };

    hold = window.setTimeout(() => {
      holding = false;
      start();
    }, NO_SIGNAL_HOLD_MS);
    const resize = new ResizeObserver(start);
    resize.observe(glass);
    resize.observe(el);
    const onReduce = () => start();
    reduce.addEventListener("change", onReduce);

    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(hold);
      resize.disconnect();
      reduce.removeEventListener("change", onReduce);
    };
  }, []);

  return (
    <p ref={ref} className={styles.noSignal}>
      No signal
    </p>
  );
}

function play(video: HTMLVideoElement) {
  void video.play().catch(() => {
    // Autoplay with sound was refused; fall back to a muted picture.
    if (video.muted) return;
    video.muted = true;
    void video.play().catch(() => {});
  });
}

function TvVideo({
  channel,
  audible,
  volume,
  powered,
  onSignal,
}: {
  channel: Channel;
  audible: boolean;
  volume: number;
  powered: boolean;
  onSignal: (signal: Signal) => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [isHorizontal, setIsHorizontal] = useState(false);
  // Which of the channel's streams is being tried; backups follow failures.
  const [attempt, setAttempt] = useState(0);
  const reported = useRef(false);
  const sources = [channel.src, ...(channel.alts ?? [])];
  const src = sources[attempt];
  const lastAttempt = attempt >= sources.length - 1;

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    let cancelled = false;
    let hls: { destroy: () => void } | null = null;

    onSignal("tuning");
    const report = (ok: boolean) => {
      if (reported.current) return;
      reported.current = true;
      reportHealth(channel, ok);
    };
    const fail = () => {
      clearTimeout(timeout);
      if (cancelled) return;
      if (!lastAttempt) {
        setAttempt((a) => a + 1);
        return;
      }
      onSignal("none");
      report(false);
    };
    const timeout = setTimeout(fail, TUNING_TIMEOUT_MS);
    const onPlaying = () => {
      clearTimeout(timeout);
      onSignal("ok");
      report(true);
    };
    const onError = fail;
    video.addEventListener("playing", onPlaying);
    video.addEventListener("error", onError);

    if (isHls(src) && !video.canPlayType("application/vnd.apple.mpegurl")) {
      import("hls.js/light").then(({ default: Hls }) => {
        if (cancelled) return;
        if (!Hls.isSupported()) return onError();
        const player = new Hls();
        player.on(Hls.Events.ERROR, (_event, data) => {
          if (data.fatal) onError();
        });
        player.loadSource(src);
        player.attachMedia(video);
        hls = player;
      }, onError);
    } else {
      video.src = src;
    }

    return () => {
      cancelled = true;
      clearTimeout(timeout);
      video.removeEventListener("playing", onPlaying);
      video.removeEventListener("error", onError);
      hls?.destroy();
      video.removeAttribute("src");
      video.load();
    };
  }, [src, lastAttempt, channel, onSignal]);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    video.muted = !audible;
    if (powered) play(video);
    else video.pause();
  }, [audible, powered, src]);

  // Loudness is heard on a curve, so square the level to make each detent
  // sound like an even step. iOS ignores this; its hardware keys own volume.
  useEffect(() => {
    const video = ref.current;
    if (video) video.volume = volume * volume;
  }, [volume, src]);

  return (
    <video
      ref={ref}
      autoPlay
      loop
      muted
      playsInline
      onLoadedMetadata={(e) => {
        const { videoWidth, videoHeight } = e.currentTarget;
        if (videoWidth > 0 && videoHeight > 0) {
          setIsHorizontal(videoWidth > videoHeight);
        }
      }}
      className={isHorizontal ? styles.videoContain : styles.videoCover}
    />
  );
}

const SHORTCUTS: Record<
  string,
  "fullscreen" | "mute" | "volumeUp" | "volumeDown" | "next" | "previous"
> = {
  f: "fullscreen",
  m: "mute",
  k: "volumeUp",
  j: "volumeDown",
  l: "next",
  h: "previous",
};

export default function TV() {
  const { channel, lineup, step } = useTv();
  const power = useStore($power);
  const sound = useStore($sound);
  const muted = useStore($muted);
  const interacted = useStore($interacted);
  const design = useStore($tvSet);
  const volume = useStore($volume);
  const audible = sound && interacted && volume > 0;
  const [signal, setSignal] = useState<Signal>("tuning");
  const [osd, setOsd] = useState(true);
  const number = channelNumber(channel, lineup);

  useEffect(() => {
    initClient();
    return silence;
  }, []);

  // YouTube-style keys. They stand aside while typing, while the guide is
  // open, and inside the remote's list, which jumps by letter.
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey
      )
        return;
      if ($guideOpen.get()) return;
      const target = event.target as HTMLElement | null;
      if (
        target?.closest(
          "input, textarea, select, [contenteditable], [role=listbox]",
        )
      ) {
        return;
      }
      const action = SHORTCUTS[event.key.toLowerCase()];
      if (!action) return;
      // Holding a key repeats only the volume, as a held rocker does.
      if (event.repeat && action !== "volumeUp" && action !== "volumeDown")
        return;
      event.preventDefault();
      if (action === "fullscreen") toggleFullscreen();
      else if (action === "mute") toggleMute();
      else if (action === "volumeUp") changeVolume(1);
      else if (action === "volumeDown") changeVolume(-1);
      else if (action === "next") step(1);
      else step(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step]);

  useEffect(() => {
    setOsd(true);
    const timeout = setTimeout(() => setOsd(false), OSD_MS);
    return () => clearTimeout(timeout);
  }, [channel?.id, power]);

  // Popularity counts minutes actually watched with the sound on.
  const watching = power && signal === "ok" && audible;
  useEffect(() => {
    if (!watching || !channel) return;
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") reportWatchMinute(channel);
    }, MINUTE_MS);
    return () => clearInterval(interval);
  }, [watching, channel]);

  return (
    <TvFrame
      design={design}
      onPrevious={() => step(-1)}
      onNext={() => step(1)}
      powerState={power ? "on" : "off"}
      onTogglePower={togglePower}
      soundEnabled={!muted}
      onToggleSound={toggleMute}
    >
      <div className={styles.player}>
        {channel && (
          <TvVideo
            key={channel.id}
            channel={channel}
            audible={audible}
            volume={volume}
            powered={power}
            onSignal={setSignal}
          />
        )}
        {signal === "none" && <NoSignal />}
        {osd && channel && (
          <p className={styles.osd} aria-hidden="true">
            <span>
              {number ? `CH ${String(number).padStart(2, "0")}` : "EXT"}
            </span>
            <span className={styles.osdName}>{channel.name}</span>
          </p>
        )}
        <VolumeHud powered={power} />
      </div>
    </TvFrame>
  );
}
