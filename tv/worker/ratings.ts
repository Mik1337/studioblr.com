import { DurableObject } from "cloudflare:workers";

const DAY_MS = 86_400_000;
const RATING_DAYS = 7;
const KEEP_DAYS = 30;
// A stream is hidden once this many different viewers fail to play it within
// a day. Viewer keys rotate daily, so one person can't reach it alone...
const FAILURES_TO_HIDE = 3;
// ...and shown again after this long, so it gets another chance.
const HIDE_FOR_MS = 3 * DAY_MS;

export type Ratings = {
  minutes: Record<string, number>;
  failing: string[];
};

const day = (at: number) => new Date(at).toISOString().slice(0, 10);

/** Watch minutes and stream health for one country's channels. */
export class CountryRatings extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS minutes (
          id TEXT NOT NULL,
          day TEXT NOT NULL,
          minutes INTEGER NOT NULL,
          PRIMARY KEY (id, day)
        );
        CREATE TABLE IF NOT EXISTS failures (
          id TEXT NOT NULL,
          viewer TEXT NOT NULL,
          at INTEGER NOT NULL,
          PRIMARY KEY (id, viewer)
        );
        CREATE TABLE IF NOT EXISTS hidden (
          id TEXT PRIMARY KEY,
          until INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS seen (
          key TEXT PRIMARY KEY,
          at INTEGER NOT NULL
        );
        DROP TABLE IF EXISTS health;
      `);
    });
  }

  /** Records whether `key` is new, so each viewer counts once per window. */
  private firstTime(key: string, now: number) {
    const { rowsWritten } = this.ctx.storage.sql.exec(
      "INSERT OR IGNORE INTO seen (key, at) VALUES (?, ?)",
      key,
      now,
    );
    return rowsWritten > 0;
  }

  /** One minute of audible viewing; at most one per viewer per minute. */
  async watch(id: string, viewer: string) {
    const now = Date.now();
    if (!this.firstTime(`w:${viewer}:${Math.floor(now / 60_000)}`, now)) return;
    this.ctx.storage.sql.exec(
      `INSERT INTO minutes (id, day, minutes) VALUES (?, ?, 1)
       ON CONFLICT (id, day) DO UPDATE SET minutes = minutes + 1`,
      id,
      day(now),
    );
    await this.scheduleCleanup();
  }

  async health(id: string, viewer: string, ok: boolean) {
    const now = Date.now();
    if (ok) {
      this.ctx.storage.sql.exec("DELETE FROM failures WHERE id = ? AND viewer = ?", id, viewer);
      return;
    }
    this.ctx.storage.sql.exec(
      `INSERT INTO failures (id, viewer, at) VALUES (?, ?, ?)
       ON CONFLICT (id, viewer) DO UPDATE SET at = excluded.at`,
      id,
      viewer,
      now,
    );
    const { viewers } = this.ctx.storage.sql
      .exec<{ viewers: number }>(
        "SELECT COUNT(*) AS viewers FROM failures WHERE id = ? AND at >= ?",
        id,
        now - DAY_MS,
      )
      .one();
    if (viewers >= FAILURES_TO_HIDE) {
      this.ctx.storage.sql.exec(
        `INSERT INTO hidden (id, until) VALUES (?, ?)
         ON CONFLICT (id) DO UPDATE SET until = excluded.until`,
        id,
        now + HIDE_FOR_MS,
      );
      this.ctx.storage.sql.exec("DELETE FROM failures WHERE id = ?", id);
    }
    await this.scheduleCleanup();
  }

  async ratings(): Promise<Ratings> {
    const now = Date.now();
    const minutes = Object.fromEntries(
      this.ctx.storage.sql
        .exec<{ id: string; total: number }>(
          "SELECT id, SUM(minutes) AS total FROM minutes WHERE day >= ? GROUP BY id",
          day(now - RATING_DAYS * DAY_MS),
        )
        .toArray()
        .map(({ id, total }) => [id, total]),
    );
    const failing = this.ctx.storage.sql
      .exec<{ id: string }>("SELECT id FROM hidden WHERE until > ?", now)
      .toArray()
      .map(({ id }) => id);
    return { minutes, failing };
  }

  private async scheduleCleanup() {
    if ((await this.ctx.storage.getAlarm()) === null) {
      await this.ctx.storage.setAlarm(Date.now() + DAY_MS);
    }
  }

  async alarm() {
    const now = Date.now();
    this.ctx.storage.sql.exec("DELETE FROM seen WHERE at < ?", now - 2 * 3_600_000);
    this.ctx.storage.sql.exec(
      "DELETE FROM minutes WHERE day < ?",
      day(now - KEEP_DAYS * DAY_MS),
    );
    this.ctx.storage.sql.exec("DELETE FROM failures WHERE at < ?", now - DAY_MS);
    this.ctx.storage.sql.exec("DELETE FROM hidden WHERE until < ?", now);
  }
}
