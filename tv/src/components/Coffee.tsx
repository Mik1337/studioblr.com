import mugImage from "~/assets/coffee-mug.png";
import styles from "./Coffee.module.scss";

export const COFFEE_URL = "https://buymeacoffee.com/miksan";

// A mug of hot coffee: on the floor beside the set, or on a portrait CRT.
export default function Coffee() {
  return (
    <a
      className={styles.coffee}
      href={COFFEE_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Buy me a coffee"
    >
      <span className={styles.label}>Buy me a coffee</span>
      <span className={styles.mug}>
        <span className={styles.steam} aria-hidden="true">
          <span />
          <span />
          <span />
        </span>
        <img
          className={styles.cup}
          src={mugImage}
          width={142}
          height={148}
          alt=""
        />
      </span>
    </a>
  );
}
