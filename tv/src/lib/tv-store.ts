import { atom, computed } from "nanostores";
import {
  playChannelChange,
  playPowerOff,
  playPowerOn,
  playVolumeStep,
  playWheelTick,
  silence,
} from "./crt-sound";
import { readUrlTvSet, writeUrlTvSet } from "./url-state";

const SOUND_KEY = "tv:sound";
const SET_KEY = "tv:set";
const VOLUME_KEY = "tv:volume";
const HD_KEY = "tv:hd";
export const VOLUME_STEPS = 16;
const DEFAULT_VOLUME = 12 / VOLUME_STEPS;

const TUBE_KEY = "tv:tube";

// "classic" still renders, but is off the roster until it's reworked.
// "flat" is the HD set: the HD key swaps it in for the tube and back.
export type TvSetId = "console" | "flat" | "classic";
export const TV_SETS: readonly { id: TvSetId; name: string }[] = [
  { id: "console", name: "CRT" },
  { id: "flat", name: "Flatscreen" },
];

const isTvSet = (value: string | null): value is TvSetId =>
  TV_SETS.some((set) => set.id === value);

// The country, channel and browse highlight live in TvProvider
// (tv-context.tsx); this store keeps the set itself and its preferences.
export const $power = atom(true);
export const $sound = atom(true);
export const $guideOpen = atom(false);
export const setGuideOpen = (open: boolean) => $guideOpen.set(open);
/** The set's volume, 0 to 1 in VOLUME_STEPS detents. */
export const $volume = atom(DEFAULT_VOLUME);
/** Whether audio is effectively muted (sound off or volume at zero). */
export const $muted = computed([$sound, $volume], (sound, volume) => !sound || volume === 0);
/** Bumped on every press of the rocker, so the level can be shown. */
export const $volumeTouched = atom(0);
export const $tvSet = atom<TvSetId>("console");
/** The flatscreen: a clean HD picture instead of the tube's scan lines. */
export const $hd = computed($tvSet, (id) => id === "flat");
// The tube the HD key returns to.
let lastTube: TvSetId = "console";
/** Becomes true after the first gesture, when browsers allow audio. */
export const $interacted = atom(false);

let screen: HTMLElement | null = null;
let initialised = false;

const canPlaySound = () =>
  $sound.get() && !matchMedia("(prefers-reduced-motion: reduce)").matches;

export function initClient() {
  if (initialised) return;
  initialised = true;
  $sound.set(localStorage.getItem(SOUND_KEY) !== "off");
  const savedVolume = Number.parseFloat(localStorage.getItem(VOLUME_KEY) ?? "");
  if (savedVolume >= 0 && savedVolume <= 1) $volume.set(savedVolume);
  const savedTube = localStorage.getItem(TUBE_KEY);
  if (isTvSet(savedTube) && savedTube !== "flat") lastTube = savedTube;
  const urlSet = readUrlTvSet();
  const savedSet = localStorage.getItem(SET_KEY);
  const initialSet = urlSet ?? (isTvSet(savedSet) ? savedSet : null);
  if (initialSet) {
    $tvSet.set(initialSet);
    if (initialSet !== "flat") lastTube = initialSet;
  }
  // HD used to be a picture setting on any set; it's the flatscreen now.
  if (!urlSet && localStorage.getItem(HD_KEY) === "on") setTvSet("flat");
  localStorage.removeItem(HD_KEY);
  writeUrlTvSet($tvSet.get());
  // The room is laid out around whichever set is standing in it.
  $tvSet.subscribe((id) => {
    document.documentElement.dataset.tvSet = id;
  });
  $hd.subscribe((hd) => {
    document.documentElement.dataset.picture = hd ? "hd" : "crt";
  });
  const onGesture = () => {
    $interacted.set(true);
    window.removeEventListener("pointerdown", onGesture);
    window.removeEventListener("keydown", onGesture);
  };
  window.addEventListener("pointerdown", onGesture);
  window.addEventListener("keydown", onGesture);
}

/** A channel change: the set wakes if it was off, otherwise it clicks over. */
export function announceChannel() {
  if (!$power.get()) togglePower();
  else if (canPlaySound()) playChannelChange();
}

export function togglePower() {
  const next = !$power.get();
  $power.set(next);
  if (!next && document.fullscreenElement) void document.exitFullscreen();
  if (!canPlaySound()) return;
  if (next) playPowerOn();
  else playPowerOff();
}

export function toggleSound() {
  const next = !$sound.get();
  $sound.set(next);
  localStorage.setItem(SOUND_KEY, next ? "on" : "off");
  if (!next) silence();
}

// One press of the rocker moves one detent. Turning it up while the set is
// muted brings the sound back, as on a Mac.
export function changeVolume(steps: number) {
  const current = Math.round($volume.get() * VOLUME_STEPS);
  const next = Math.min(VOLUME_STEPS, Math.max(0, current + steps)) / VOLUME_STEPS;
  $volumeTouched.set($volumeTouched.get() + 1);
  if (steps > 0 && !$sound.get()) toggleSound();
  setVolume(next);
}

let volumeBeforeMute = DEFAULT_VOLUME;

// Mute remembers the level, so unmuting returns to it.
export function toggleMute() {
  $volumeTouched.set($volumeTouched.get() + 1);
  if (!$muted.get()) {
    volumeBeforeMute = $volume.get();
    setVolume(0);
  } else {
    if (!$sound.get()) toggleSound();
    if ($volume.get() === 0) setVolume(volumeBeforeMute || DEFAULT_VOLUME);
  }
}

function setVolume(next: number) {
  if (next === $volume.get()) return;
  $volume.set(next);
  localStorage.setItem(VOLUME_KEY, String(next));
  if ($power.get() && canPlaySound()) playVolumeStep(next);
}

export function wheelTick() {
  if (canPlaySound()) playWheelTick();
}

export function toggleHd() {
  setTvSet($hd.get() ? lastTube : "flat");
}

export function setTvSet(id: TvSetId) {
  $tvSet.set(id);
  localStorage.setItem(SET_KEY, id);
  writeUrlTvSet(id);
  if (id === "flat") return;
  lastTube = id;
  localStorage.setItem(TUBE_KEY, id);
}

export function cycleTvSet(delta: number) {
  const index = TV_SETS.findIndex((set) => set.id === $tvSet.get());
  const next = TV_SETS[(index + delta + TV_SETS.length) % TV_SETS.length];
  setTvSet(next.id);
}

export function registerScreen(element: HTMLElement | null) {
  screen = element;
}

export function toggleFullscreen() {
  if (document.fullscreenElement) {
    void document.exitFullscreen();
    return;
  }
  if (!screen) return;
  if (screen.requestFullscreen) {
    void screen.requestFullscreen().catch(() => {});
    return;
  }
  // iOS Safari only lets the video element itself go fullscreen.
  const video = screen.querySelector("video") as
    | (HTMLVideoElement & { webkitEnterFullscreen?: () => void })
    | null;
  video?.webkitEnterFullscreen?.();
}
