import { useEffect, useRef, useState } from "react";
import Coffee from "~/components/Coffee";
import SidePanel from "~/components/SidePanel";
import TV from "~/components/Tv";
import TvGuide from "~/components/TvGuide";
import WorldClock from "~/components/WorldClock";
import { playLampClick } from "~/lib/crt-sound";
import { TvProvider } from "~/lib/tv-context";
import styles from "./App.module.scss";

const ROOM_KEY = "tv:room";
const root = document.documentElement;

// A pull sets the lamp swinging from the ceiling, settling like a pendulum.
const SWAY = [0, 3.2, -2.3, 1.4, -0.7, 0.25, 0].map((deg) => ({
  transform: `rotate(${deg}deg)`,
  easing: "cubic-bezier(0.37, 0, 0.63, 1)",
}));

// The pendant is the room's light switch. index.html lights the room before
// first paint; this keeps it in step after that.
function Lamp() {
  const rigRef = useRef<HTMLSpanElement>(null);
  const [lit, setLit] = useState(() => root.dataset.room === "light");

  useEffect(() => {
    const systemDark = matchMedia("(prefers-color-scheme: dark)");
    // When the system changes appearance, the room follows it again.
    const follow = (event: MediaQueryListEvent) => {
      localStorage.removeItem(ROOM_KEY);
      root.dataset.room = event.matches ? "dark" : "light";
      setLit(!event.matches);
    };
    systemDark.addEventListener("change", follow);
    return () => systemDark.removeEventListener("change", follow);
  }, []);

  const toggle = () => {
    const next = root.dataset.room === "light" ? "dark" : "light";
    root.dataset.room = next;
    localStorage.setItem(ROOM_KEY, next);
    if (localStorage.getItem("tv:sound") !== "off") playLampClick();
    setLit(next === "light");

    const rig = rigRef.current;
    if (!rig || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    rig.getAnimations().forEach((animation) => animation.cancel());
    rig.animate(SWAY, { duration: 1800 });
  };

  // The switch goes on the pull, not on letting go. Keyboards arrive as a
  // click with no pointer behind it.
  return (
    <button
      type="button"
      className={styles.lamp}
      aria-label="Lamp"
      aria-pressed={lit}
      title={lit ? "Turn off the lamp" : "Turn on the lamp"}
      onPointerDown={(event) => {
        if (event.button === 0) toggle();
      }}
      onClick={(event) => {
        if (event.detail === 0) toggle();
      }}
    >
      <span ref={rigRef} className={styles.lampRig}>
        <span className={styles.lampCord} />
        <span className={styles.lampCone} />
        <span className={styles.lampShade} />
        <span className={styles.lampRim} />
        <span className={styles.lampCap} />
      </span>
    </button>
  );
}

export default function App() {
  return (
    <TvProvider>
      <div className={styles.app}>
        <main className={styles.scene}>
          <h1 className="visually-hidden">World TV by Studio BLR</h1>
          <div className={styles.wall} aria-hidden="true" />
          <div className={styles.floor} aria-hidden="true" />
          <div className={styles.lit} aria-hidden="true" />
          <div className={styles.spill} aria-hidden="true">
            <div className={styles.glow} />
          </div>
          <div className={styles.grain} aria-hidden="true" />
          <div className={styles.map}>
            <WorldClock />
          </div>
          <Lamp />
          <div className={styles.stage}>
            <div className={styles.shadow} aria-hidden="true" />
            <TV />
          </div>
          <Coffee />
          <TvGuide />
          <SidePanel />
        </main>
      </div>
    </TvProvider>
  );
}
