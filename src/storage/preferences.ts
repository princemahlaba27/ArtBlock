import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

const FLAGS_KEY = '@artblock/flags';
const LATER_KEY = '@artblock/draw-later';
const FEEDBACK_KEY = '@artblock/feedback';

export type AppFlags = {
  sessions: number;
  firstSketchSession: number | null;
  attAsked: boolean;
  paywallPassed: boolean;
  premium: boolean;
  tracesCompleted: number;
  freeTracesRemaining: number;
};

export type DrawLaterIdea = {
  id: string;
  title: string;
  subjectId: string;
  plantId: string;
  frameId: string;
  quoteId: string;
  savedAt: string;
};

const emptyFlags = (): AppFlags => ({
  sessions: 0,
  firstSketchSession: null,
  attAsked: false,
  paywallPassed: false,
  premium: false,
  tracesCompleted: 0,
  freeTracesRemaining: 2,
});

function readFlags(value: unknown): AppFlags {
  const flags = emptyFlags();
  if (!value || typeof value !== 'object') return flags;
  const raw = value as Partial<AppFlags>;
  if (typeof raw.sessions === 'number') flags.sessions = raw.sessions;
  if (typeof raw.firstSketchSession === 'number') flags.firstSketchSession = raw.firstSketchSession;
  if (typeof raw.attAsked === 'boolean') flags.attAsked = raw.attAsked;
  if (typeof raw.paywallPassed === 'boolean') flags.paywallPassed = raw.paywallPassed;
  if (typeof raw.premium === 'boolean') flags.premium = raw.premium;
  else flags.premium = flags.paywallPassed;
  if (typeof raw.tracesCompleted === 'number') flags.tracesCompleted = Math.max(0, Math.floor(raw.tracesCompleted));
  flags.freeTracesRemaining =
    typeof raw.freeTracesRemaining === 'number'
      ? Math.max(0, Math.min(2, Math.floor(raw.freeTracesRemaining)))
      : Math.max(0, 2 - flags.tracesCompleted);
  return flags;
}

async function loadFlags(): Promise<AppFlags> {
  const raw = await AsyncStorage.getItem(FLAGS_KEY);
  if (!raw) return emptyFlags();
  return readFlags(JSON.parse(raw) as unknown);
}

async function storeFlags(flags: AppFlags): Promise<void> {
  await AsyncStorage.setItem(FLAGS_KEY, JSON.stringify(flags));
}

export async function bumpSession(): Promise<AppFlags> {
  const flags = await loadFlags();
  flags.sessions += 1;
  await storeFlags(flags);
  return flags;
}

export async function currentFlags(): Promise<AppFlags> {
  return loadFlags();
}

const ONBOARDING_COMPLETED_KEY = '@artblock_onboarding_completed';

export async function hasCompletedOnboarding(): Promise<boolean> {
  return (await AsyncStorage.getItem(ONBOARDING_COMPLETED_KEY)) === 'true';
}

export async function markOnboardingCompleted(): Promise<void> {
  await AsyncStorage.setItem(ONBOARDING_COMPLETED_KEY, 'true');
}

export async function setFreeTracesRemaining(remaining: number): Promise<void> {
  const flags = await loadFlags();
  flags.freeTracesRemaining = Math.max(0, Math.min(2, Math.floor(remaining)));
  await storeFlags(flags);
}

export async function getFreeTracesRemaining(): Promise<number> {
  return (await loadFlags()).freeTracesRemaining;
}

export async function shouldAskTracking(): Promise<boolean> {
  const flags = await loadFlags();
  return (
    flags.firstSketchSession != null &&
    flags.sessions > flags.firstSketchSession &&
    !flags.attAsked
  );
}

export async function markTrackingAsked(): Promise<void> {
  const flags = await loadFlags();
  flags.attAsked = true;
  await storeFlags(flags);
}

export async function markPaywallPassed(): Promise<void> {
  const flags = await loadFlags();
  flags.paywallPassed = true;
  await storeFlags(flags);
}

export async function isPaywallPassed(): Promise<boolean> {
  const flags = await loadFlags();
  return flags.paywallPassed || flags.premium;
}

/** Local stand-in for a store subscription. Also opens the paywall gate. */
export async function grantPremium(): Promise<void> {
  const flags = await loadFlags();
  flags.premium = true;
  flags.paywallPassed = true;
  await storeFlags(flags);
}

export async function isPremium(): Promise<boolean> {
  const flags = await loadFlags();
  return flags.premium || flags.paywallPassed;
}

const FREE_TRACE_KEY = 'hasUsedFreeTrace';

let freeTraceLatched = false;

/** The one free visit to the canvas and the camera HUD. */
export async function hasUsedFreeTrace(): Promise<boolean> {
  if (freeTraceLatched) return true;
  const value = await AsyncStorage.getItem(FREE_TRACE_KEY);
  freeTraceLatched = value === 'true';
  return freeTraceLatched;
}

/** Set when the camera HUD is actually on screen, so that trace can finish. */
export async function markFreeTraceUsed(): Promise<void> {
  freeTraceLatched = true;
  await AsyncStorage.setItem(FREE_TRACE_KEY, 'true');
}

const FIRST_TRACE_KEY = 'hasCompletedFirstTrace';

let firstTraceLatched = false;
let reviewRequestInFlight = false;

export async function hasCompletedFirstTrace(): Promise<boolean> {
  if (firstTraceLatched) return true;
  const value = await AsyncStorage.getItem(FIRST_TRACE_KEY);
  firstTraceLatched = value === 'true';
  return firstTraceLatched;
}

export async function markFirstTraceComplete(): Promise<void> {
  firstTraceLatched = true;
  await AsyncStorage.setItem(FIRST_TRACE_KEY, 'true');
}

export async function getTracesCompleted(): Promise<number> {
  const flags = await loadFlags();
  return flags.tracesCompleted;
}

/** Call once a full AR trace has been captured and opened in Reveal. */
export async function markTraceCompleted(): Promise<number> {
  const flags = await loadFlags();
  flags.tracesCompleted += 1;
  flags.freeTracesRemaining = Math.max(0, flags.freeTracesRemaining - 1);
  await storeFlags(flags);
  return flags.tracesCompleted;
}

/** Store review runs once, after the first finished trace. Later saves do not ask again. */
export async function requestReviewAfterFirstTrace(): Promise<void> {
  if (Platform.OS === 'web' || reviewRequestInFlight) return;
  reviewRequestInFlight = true;
  try {
    if (await hasCompletedFirstTrace()) return;
    const storeReview = await import('expo-store-review');
    if (!(await storeReview.isAvailableAsync())) return;
    await markFirstTraceComplete();
    await storeReview.requestReview();
  } finally {
    reviewRequestInFlight = false;
  }
}

/** Another deck opens the paywall once the free trace is spent. */
export async function mustShowPaywall(): Promise<boolean> {
  if (await isPremium()) return false;
  return (await getTracesCompleted()) >= 2;
}

/** Remember which visit the first saved drawing happened on. */
export async function noteSketchSaved(): Promise<void> {
  const flags = await loadFlags();
  if (flags.firstSketchSession == null) {
    flags.firstSketchSession = Math.max(flags.sessions, 1);
    await storeFlags(flags);
  }
}

export async function saveDrawLater(idea: Omit<DrawLaterIdea, 'id' | 'savedAt'>): Promise<void> {
  const raw = await AsyncStorage.getItem(LATER_KEY);
  const existing: DrawLaterIdea[] = raw ? (JSON.parse(raw) as DrawLaterIdea[]) : [];
  const next: DrawLaterIdea = {
    ...idea,
    id: `${Date.now().toString(36)}`,
    savedAt: new Date().toISOString(),
  };
  await AsyncStorage.setItem(LATER_KEY, JSON.stringify([next, ...existing].slice(0, 40)));
}

export async function saveFeedback(note: string, stars: number): Promise<void> {
  const raw = await AsyncStorage.getItem(FEEDBACK_KEY);
  const existing: unknown[] = raw ? (JSON.parse(raw) as unknown[]) : [];
  existing.unshift({ note, stars, savedAt: new Date().toISOString() });
  await AsyncStorage.setItem(FEEDBACK_KEY, JSON.stringify(existing.slice(0, 40)));
}
