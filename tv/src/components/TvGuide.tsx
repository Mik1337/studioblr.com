import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useStore } from "@nanostores/react";
import { Drawer } from "vaul";
import { Search, Tv, X } from "lucide-react";
import { countryFlag, countryName, type CatalogCountry, type Channel } from "~/lib/channels";
import { useTv } from "~/lib/tv-context";
import {
  $guideOpen,
  $tvSet,
  TV_SETS,
  initClient,
  setGuideOpen,
  setTvSet,
  type TvSetId,
} from "~/lib/tv-store";
import { useIsMobile } from "~/lib/use-is-mobile";
import styles from "./TvGuide.module.scss";

type ResultItem =
  | { kind: "channel"; channel: Channel; index: number }
  | { kind: "country"; country: CatalogCountry }
  | { kind: "set"; id: TvSetId; name: string };

const formatCategory = (raw: string) => raw.charAt(0).toUpperCase() + raw.slice(1);

const channelMeta = (channel: Channel) =>
  [...(channel.categories ?? []).map(formatCategory), channel.quality]
    .filter(Boolean)
    .join(" · ");

export default function TvGuide() {
  const {
    catalog,
    country,
    stations,
    channel: playing,
    browsing: highlight,
    browse,
    selectCountry,
    tune,
  } = useTv();
  const tvSet = useStore($tvSet);
  const mobile = useIsMobile();

  const open = useStore($guideOpen);
  const setOpen = (next: boolean | ((prev: boolean) => boolean)) => {
    setGuideOpen(typeof next === "function" ? next($guideOpen.get()) : next);
  };
  const [query, setQuery] = useState("");
  // On phones each tab keeps its own search.
  const [countryQuery, setCountryQuery] = useState("");
  // The phone's tabs are the remote's two lists, so they move together.
  const tab = highlight.view;
  const [category, setCategory] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const [isMac, setIsMac] = useState(true);

  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const countryListRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);

  useEffect(initClient, []);

  useEffect(() => {
    setIsMac(/mac|iphone|ipad|ipod/i.test(navigator.platform || navigator.userAgent));
  }, []);

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((prev) => !prev);
      } else if (event.key === "Escape" && open && !mobile) {
        event.preventDefault();
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, mobile]);

  useEffect(() => {
    if (open) {
      // Phones would throw the keyboard over the list; let people tap in.
      if (!mobile) requestAnimationFrame(() => inputRef.current?.focus());
    } else {
      setQuery("");
      setCountryQuery("");
      setCategory(null);
      setActive(0);
    }
  }, [open, mobile]);

  useEffect(() => {
    setCategory(null);
    setActive(0);
  }, [country]);

  const channels = stations.state === "ready" ? stations.channels : [];
  const q = query.trim().toLowerCase();
  const countryQ = (mobile ? countryQuery : query).trim().toLowerCase();

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const ch of channels) {
      for (const cat of ch.categories ?? []) {
        counts.set(cat, (counts.get(cat) ?? 0) + 1);
      }
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([name]) => name);
  }, [channels]);

  const matchingCountries = useMemo(() => {
    if (!countryQ) return catalog;
    return catalog.filter(
      (c) => c.name.toLowerCase().includes(countryQ) || c.code.toLowerCase() === countryQ,
    );
  }, [catalog, countryQ]);

  const matchingChannels = useMemo(() => {
    return channels
      .map((channel, index) => ({ channel, index }))
      .filter(({ channel }) => {
        if (category && !channel.categories?.includes(category)) return false;
        if (!q) return true;
        if (channel.name.toLowerCase().includes(q)) return true;
        if (channel.quality?.toLowerCase().includes(q)) return true;
        if (channel.categories?.some((c) => c.toLowerCase().includes(q))) return true;
        if (channel.labels?.some((l) => l.toLowerCase().includes(q))) return true;
        return false;
      });
  }, [channels, category, q]);

  const matchingSets = useMemo(() => {
    if (!q) return [];
    return TV_SETS.filter((s) => s.name.toLowerCase().includes(q) || "tv set".includes(q));
  }, [q]);

  const results = useMemo<ResultItem[]>(() => {
    const items: ResultItem[] = [];
    if (q) {
      for (const s of matchingSets) items.push({ kind: "set", id: s.id, name: s.name });
      for (const c of matchingCountries.slice(0, 6)) {
        if (c.code !== country) items.push({ kind: "country", country: c });
      }
    }
    for (const entry of matchingChannels) {
      items.push({ kind: "channel", channel: entry.channel, index: entry.index });
    }
    return items;
  }, [q, matchingSets, matchingCountries, country, matchingChannels]);

  useEffect(() => {
    setActive(0);
  }, [q, category]);

  // The row the remote has highlighted, or what's on air.
  const highlightedId =
    highlight.id ?? (highlight.view === "channels" ? (playing?.id ?? null) : country);
  const isHighlighted = (item: ResultItem) =>
    item.kind === "channel"
      ? highlight.view === "channels" && item.channel.id === highlightedId
      : item.kind === "country" &&
        highlight.view === "countries" &&
        item.country.code === highlightedId;

  // Opening the guide, or moving the remote, lands on the remote's row.
  useEffect(() => {
    if (!open) return;
    const index = results.findIndex(isHighlighted);
    if (index >= 0) setActive(index);
  }, [open, highlight]);

  // On phones, open each tab with the remote's row in view.
  useEffect(() => {
    if (!open || !mobile) return;
    const frame = requestAnimationFrame(() => {
      const row = sheetRef.current?.querySelector<HTMLElement>("[data-active]");
      const list = row?.closest<HTMLElement>("[data-vaul-no-drag]");
      if (!row || !list) return;
      const rowBox = row.getBoundingClientRect();
      const listBox = list.getBoundingClientRect();
      list.scrollTop += rowBox.top - listBox.top - (list.clientHeight - rowBox.height) / 2;
    });
    return () => cancelAnimationFrame(frame);
  }, [open, mobile, tab]);

  // On desktop, open the sidebar with the selected country in view.
  useEffect(() => {
    if (!open || mobile) return;
    const frame = requestAnimationFrame(() => {
      const list = countryListRef.current;
      const row = list?.querySelector<HTMLElement>("[data-selected]");
      if (!list || !row) return;
      list.scrollTop = row.offsetTop - (list.clientHeight - row.offsetHeight) / 2;
    });
    return () => cancelAnimationFrame(frame);
  }, [open, mobile, country]);

  // Moving through the guide moves the remote's highlight too.
  const highlightRow = (index: number) => {
    setActive(index);
    const item = results[index];
    if (item?.kind === "channel") browse("channels", item.channel.id);
    else if (item?.kind === "country") browse("countries", item.country.code);
  };

  const activate = (item: ResultItem) => {
    if (item.kind === "channel") {
      tune(item.channel);
      setOpen(false);
    } else if (item.kind === "country") {
      void selectCountry(item.country.code);
      setQuery("");
      inputRef.current?.focus();
    } else {
      setTvSet(item.id);
      setOpen(false);
    }
  };

  const pickCountry = (code: string) => {
    if (mobile) {
      setCountryQuery("");
      setQuery("");
      browse("channels");
    } else {
      if (highlight.view === "countries") browse("countries", code);
      if (q) setQuery("");
    }
    void selectCountry(code);
  };

  const onInputKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      highlightRow(Math.min(results.length - 1, active + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      highlightRow(Math.max(0, active - 1));
    } else if (event.key === "Enter" && results[active]) {
      event.preventDefault();
      activate(results[active]);
    }
  };

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>("[data-active='true']");
    el?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const shortcut = isMac ? "⌘K" : "Ctrl K";

  const countryRows = matchingCountries.map((c) => (
    <button
      key={c.code}
      type="button"
      className={styles.countryRow}
      data-selected={c.code === country || undefined}
      data-active={(highlight.view === "countries" && c.code === highlightedId) || undefined}
      onClick={() => pickCountry(c.code)}
    >
      <span className={styles.flag} aria-hidden="true">
        {c.flag}
      </span>
      <span className={styles.countryName}>{c.name}</span>
      <span className={styles.count}>{c.channels}</span>
    </button>
  ));

  const categoryPills = categories.length > 0 && (
    <div className={styles.pills} role="group" aria-label="Filter by category">
      <button
        type="button"
        className={styles.pill}
        data-selected={category === null || undefined}
        onClick={() => setCategory(null)}
      >
        All
      </button>
      {categories.map((cat) => (
        <button
          key={cat}
          type="button"
          className={styles.pill}
          data-selected={category === cat || undefined}
          onClick={() => setCategory(category === cat ? null : cat)}
        >
          {formatCategory(cat)}
        </button>
      ))}
    </div>
  );

  const channelCount =
    stations.state === "loading"
      ? "Scanning…"
      : `${matchingChannels.length} ${matchingChannels.length === 1 ? "channel" : "channels"}`;

  const setPicker = (
    <div className={styles.setGroup} role="group" aria-label="TV set">
      <span className={styles.setLabel}>
        <Tv aria-hidden="true" />
        TV Set
      </span>
      <div className={styles.segmented}>
        {TV_SETS.map((set) => (
          <button
            key={set.id}
            type="button"
            className={styles.segment}
            aria-pressed={tvSet === set.id}
            data-selected={tvSet === set.id || undefined}
            onClick={() => setTvSet(set.id)}
          >
            {set.name}
          </button>
        ))}
      </div>
    </div>
  );

  const channelRow = (channel: Channel, index: number, rowProps: object = {}) => {
    const meta = channelMeta(channel);
    return (
      <button
        key={channel.id}
        type="button"
        className={styles.row}
        onClick={() => {
          tune(channel);
          setOpen(false);
        }}
        {...rowProps}
      >
        <span className={styles.chNum}>{String(index + 1).padStart(2, "0")}</span>
        <span className={styles.rowMain}>
          <span className={styles.rowName}>{channel.name}</span>
          {meta && <span className={styles.rowMeta}>{meta}</span>}
        </span>
        {channel.id === playing?.id && <span className={styles.live}>On air</span>}
      </button>
    );
  };

  const book = tvSet === "console" ? null : (
    <button
      type="button"
      className={styles.book}
      aria-label="Open TV Guide"
      title="TV Guide"
      onClick={() => setOpen(true)}
    >
      <span className={styles.bookCover} aria-hidden="true" />
      <span className={styles.bookSpine} aria-hidden="true">
        TV Guide
      </span>
    </button>
  );

  if (mobile) {
    const searchValue = tab === "countries" ? countryQuery : query;
    const setSearch = tab === "countries" ? setCountryQuery : setQuery;
    return (
      <>
        {book}
        <Drawer.Root open={open} onOpenChange={setOpen}>
          <Drawer.Portal>
            <Drawer.Overlay className={styles.sheetOverlay} />
            <Drawer.Content
              ref={sheetRef}
              className={styles.sheet}
              aria-describedby={undefined}
            >
              <Drawer.Handle className={styles.sheetHandle} />
              <Drawer.Title className="visually-hidden">TV Guide</Drawer.Title>

              <div className={styles.tabs} role="tablist" aria-label="Guide">
                {(["countries", "channels"] as const).map((id) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    id={`guide-tab-${id}`}
                    aria-controls={`guide-panel-${id}`}
                    aria-selected={tab === id}
                    className={styles.tab}
                    data-selected={tab === id || undefined}
                    onClick={() => browse(id)}
                  >
                    {id === "countries" ? "Countries" : "Channels"}
                  </button>
                ))}
              </div>

              <div className={styles.sheetSearch}>
                <Search className={styles.searchIcon} aria-hidden="true" />
                <input
                  ref={inputRef}
                  type="search"
                  className={styles.input}
                  value={searchValue}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={
                    tab === "countries"
                      ? "Search countries"
                      : `Search ${country ? countryName(country) : ""} channels`
                  }
                  aria-label={tab === "countries" ? "Search countries" : "Search channels"}
                  autoComplete="off"
                  spellCheck={false}
                  enterKeyHint="search"
                />
                {searchValue && (
                  <button
                    type="button"
                    className={styles.clear}
                    aria-label="Clear search"
                    onClick={() => setSearch("")}
                  >
                    <X aria-hidden="true" />
                  </button>
                )}
              </div>

              {tab === "countries" ? (
                <div
                  id="guide-panel-countries"
                  role="tabpanel"
                  aria-labelledby="guide-tab-countries"
                  className={styles.sheetList}
                  data-vaul-no-drag=""
                >
                  {countryRows.length ? (
                    countryRows
                  ) : (
                    <p className={styles.empty}>No matching countries.</p>
                  )}
                </div>
              ) : (
                <div
                  id="guide-panel-channels"
                  role="tabpanel"
                  aria-labelledby="guide-tab-channels"
                  className={styles.sheetPanel}
                >
                  <div className={styles.sheetChannelHeader}>
                    <p className={styles.currentCountry}>
                      {country ? `${countryFlag(country)} ${countryName(country)}` : "Channels"}
                      <span className={styles.channelCount}>{channelCount}</span>
                    </p>
                    {categoryPills}
                  </div>
                  <div className={styles.sheetList} data-vaul-no-drag="">
                    {stations.state === "loading" ? (
                      <p className={styles.empty}>Scanning channels…</p>
                    ) : matchingChannels.length === 0 ? (
                      <p className={styles.empty}>No matching channels.</p>
                    ) : (
                      matchingChannels.map(({ channel, index }) =>
                        channelRow(channel, index, {
                          "data-active": channel.id === highlightedId || undefined,
                        }),
                      )
                    )}
                  </div>
                </div>
              )}

              <footer className={styles.sheetFooter}>{setPicker}</footer>
            </Drawer.Content>
          </Drawer.Portal>
        </Drawer.Root>
      </>
    );
  }

  return (
    <>
      {book}

      {open && (
        <div
          className={styles.backdrop}
          role="presentation"
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) setOpen(false);
          }}
        >
          <div className={styles.dialog} role="dialog" aria-modal="true" aria-label="TV Guide">
            <div className={styles.searchBar}>
              <Search className={styles.searchIcon} aria-hidden="true" />
              <input
                ref={inputRef}
                type="search"
                className={styles.input}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={onInputKey}
                placeholder="Search channels, countries, categories, quality, or TV set…"
                aria-label="Search TV Guide"
                autoComplete="off"
                spellCheck={false}
              />
              {query && (
                <button
                  type="button"
                  className={styles.clear}
                  aria-label="Clear search"
                  onClick={() => {
                    setQuery("");
                    inputRef.current?.focus();
                  }}
                >
                  <X aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                className={styles.close}
                aria-label="Close TV Guide"
                onClick={() => setOpen(false)}
              >
                Esc
              </button>
            </div>

            <div className={styles.body}>
              <aside className={styles.countries} aria-label="Countries">
                <p className={styles.railTitle}>
                  Countries <span>{matchingCountries.length}</span>
                </p>
                <div ref={countryListRef} className={styles.countryList}>{countryRows}</div>
              </aside>

              <section className={styles.channels} aria-label="Channels">
                <div className={styles.channelHeader}>
                  <p className={styles.currentCountry}>
                    {country ? `${countryFlag(country)} ${countryName(country)}` : "Channels"}
                    <span className={styles.channelCount}>{channelCount}</span>
                  </p>
                  {categoryPills}
                </div>

                <div
                  ref={listRef}
                  className={styles.results}
                  role="listbox"
                  aria-label="Guide results"
                >
                  {stations.state === "loading" && !q ? (
                    <p className={styles.empty}>Scanning channels…</p>
                  ) : results.length === 0 ? (
                    <p className={styles.empty}>No matching channels or countries.</p>
                  ) : (
                    results.map((item, idx) => {
                      const isActive = idx === active;
                      const rowProps = {
                        role: "option",
                        "aria-selected": isActive,
                        "data-active": isActive || undefined,
                        onMouseEnter: () => highlightRow(idx),
                      };
                      if (item.kind === "set") {
                        return (
                          <button
                            key={`set:${item.id}`}
                            type="button"
                            className={styles.row}
                            onClick={() => activate(item)}
                            {...rowProps}
                          >
                            <span className={styles.badge}>
                              <Tv aria-hidden="true" />
                            </span>
                            <span className={styles.rowMain}>
                              <span className={styles.rowName}>{item.name} TV</span>
                              <span className={styles.rowMeta}>Switch TV set</span>
                            </span>
                            {item.id === tvSet && <span className={styles.live}>Active</span>}
                          </button>
                        );
                      }
                      if (item.kind === "country") {
                        return (
                          <button
                            key={`country:${item.country.code}`}
                            type="button"
                            className={styles.row}
                            onClick={() => activate(item)}
                            {...rowProps}
                          >
                            <span className={styles.badge} aria-hidden="true">
                              {item.country.flag}
                            </span>
                            <span className={styles.rowMain}>
                              <span className={styles.rowName}>{item.country.name}</span>
                              <span className={styles.rowMeta}>
                                Switch country · {item.country.channels} channels
                              </span>
                            </span>
                          </button>
                        );
                      }
                      return channelRow(item.channel, item.index, rowProps);
                    })
                  )}
                </div>
              </section>
            </div>

            <footer className={styles.footer}>
              {setPicker}
              <p className={styles.hints} aria-hidden="true">
                <span>
                  <kbd>↑</kbd>
                  <kbd>↓</kbd> Navigate
                </span>
                <span>
                  <kbd>↵</kbd> Tune
                </span>
                <span>
                  <kbd>Esc</kbd> Close
                </span>
              </p>
            </footer>
          </div>
        </div>
      )}
    </>
  );
}
