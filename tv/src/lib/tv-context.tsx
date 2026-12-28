import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  fetchCatalogIndex,
  fetchCountryChannels,
  fetchCountryRatings,
  fetchViewerCountry,
  rankPopular,
  type CatalogCountry,
  type Channel,
} from "./channels";
import { announceChannel } from "./tv-store";
import { readUrlTarget, writeUrlTarget } from "./url-state";

// BLR is Bengaluru, so India is home when we can't tell where a viewer is.
const HOME_COUNTRY = "IN";

export type Stations =
  | { state: "loading" }
  | { state: "ready"; channels: Channel[] }
  | { state: "error"; message: string };

export type BrowseView = "countries" | "channels";
/**
 * What the remote and the TV Guide both have highlighted: which list, and
 * the row's id (a channel id or a country code). With no id, both fall back
 * to whatever is on air.
 */
export type Browse = { view: BrowseView; id: string | null };

type State = {
  catalog: CatalogCountry[];
  /** The selected country: its stations are the lineup the set steps through. */
  country: string;
  stations: Stations;
  /** The same channels, most watched first, for the Popular list. */
  popular: Channel[];
  channel: Channel | null;
  browsing: Browse;
};

type Actions = {
  selectCountry: (
    code: string,
    options?: { channelId?: string | null; tuneIn?: boolean },
  ) => Promise<void>;
  tune: (channel: Channel) => void;
  step: (delta: number) => void;
  browse: (view: BrowseView, id?: string | null) => void;
  /** Moves the highlight within whichever list is showing. */
  highlight: (id: string | null) => void;
};

type Tv = State &
  Actions & {
    lineup: Channel[];
    /** The country the map shows: the one being browsed, else the selected one. */
    focusCountry: string;
  };

const TvContext = createContext<Tv | null>(null);

export function useTv() {
  const tv = useContext(TvContext);
  if (!tv) throw new Error("useTv must be used inside <TvProvider>");
  return tv;
}

export function channelNumber(channel: Channel | null, lineup: Channel[]) {
  if (!channel) return null;
  const index = lineup.findIndex((c) => c.id === channel.id);
  return index === -1 ? null : index + 1;
}

const lineupOf = (stations: Stations) =>
  stations.state === "ready" ? stations.channels : [];

/**
 * The one place the country, the channel and the highlight change, so the
 * set, the remote, the guide and the map can never disagree. Selecting a
 * country tunes its first catalog channel; tuning a channel selects its
 * country.
 */
export function TvProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({
    catalog: [],
    country: "",
    stations: { state: "loading" },
    popular: [],
    channel: null,
    browsing: { view: "channels", id: null },
  });
  // Actions read and write through this, so a chain of them in one event
  // (select a country, then tune in it) always sees the latest state.
  const live = useRef(state);
  const started = useRef(false);

  const actions = useMemo<Actions>(() => {
    let request: AbortController | null = null;

    const update = (patch: Partial<State>) => {
      live.current = { ...live.current, ...patch };
      setState(live.current);
    };

    const browse = (view: BrowseView, id: string | null = null) => {
      const current = live.current.browsing;
      if (current.view === view && current.id === id) return;
      update({ browsing: { view, id } });
    };

    const load = async (code: string) => {
      request?.abort();
      const controller = new AbortController();
      request = controller;
      // A new country's list opens on whatever is on air in it.
      if (code !== live.current.country && live.current.browsing.view === "channels") {
        browse("channels");
      }
      update({ country: code, stations: { state: "loading" }, popular: [] });
      try {
        const [channels, ratings] = await Promise.all([
          fetchCountryChannels(code, controller.signal),
          fetchCountryRatings(code, controller.signal),
        ]);
        if (request !== controller) return null;
        update({
          stations: { state: "ready", channels },
          popular: rankPopular(channels, ratings),
        });
        return channels;
      } catch (error) {
        if ((error as Error).name !== "AbortError") {
          update({
            stations: { state: "error", message: "Couldn't load stations." },
            popular: [],
          });
        }
        return null;
      }
    };

    const tune = (channel: Channel) => {
      const { channel: current, country } = live.current;
      if (channel.country && channel.country !== country) void load(channel.country);
      if (channel.src === current?.src) return;
      update({ channel });
      writeUrlTarget(channel);
      // Changing channel moves the highlight along with the picture.
      if (live.current.browsing.view === "channels") browse("channels", channel.id);
      announceChannel();
    };

    const selectCountry: Actions["selectCountry"] = async (
      code,
      { channelId = null, tuneIn = true } = {},
    ) => {
      const channels = await load(code);
      if (!tuneIn || !channels?.length || live.current.country !== code) return;
      const wanted = channelId && channels.find((c) => c.id === channelId);
      if (wanted) tune(wanted);
      else if (live.current.channel?.country !== code) tune(channels[0]);
    };

    const step = (delta: number) => {
      const lineup = lineupOf(live.current.stations);
      if (!lineup.length) return;
      const current = live.current.channel;
      const index = current ? lineup.findIndex((c) => c.id === current.id) : -1;
      const next = index === -1 ? 0 : (index + delta + lineup.length) % lineup.length;
      tune(lineup[next]);
    };

    const highlight = (id: string | null) => browse(live.current.browsing.view, id);

    return { selectCountry, tune, step, browse, highlight };
  }, []);

  // Like Broadcast Atlas: open on the URL's channel if given, otherwise the
  // viewer's own country, first channel in the catalog.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      const target = readUrlTarget();
      if (target.custom) {
        live.current = { ...live.current, channel: target.custom };
        setState(live.current);
        writeUrlTarget(target.custom);
      }
      const [catalog, viewer] = await Promise.all([
        fetchCatalogIndex().catch(() => [] as CatalogCountry[]),
        fetchViewerCountry(),
      ]);
      live.current = { ...live.current, catalog };
      setState(live.current);
      const has = (code: string | null) => !!code && catalog.some((c) => c.code === code);
      const country = has(target.country)
        ? target.country!
        : has(viewer)
          ? viewer!
          : has(HOME_COUNTRY)
            ? HOME_COUNTRY
            : catalog[0]?.code;
      if (country) {
        await actions.selectCountry(country, {
          channelId: target.channelId,
          tuneIn: !target.custom,
        });
      } else if (!target.custom) {
        live.current = {
          ...live.current,
          stations: { state: "error", message: "Couldn't load stations." },
          popular: [],
        };
        setState(live.current);
      }
    })();
  }, [actions]);

  const value = useMemo<Tv>(() => {
    const { browsing, country, channel } = state;
    return {
      ...state,
      ...actions,
      lineup: lineupOf(state.stations),
      focusCountry:
        (browsing.view === "countries" && browsing.id) || country || channel?.country || "",
    };
  }, [state, actions]);

  return <TvContext.Provider value={value}>{children}</TvContext.Provider>;
}
