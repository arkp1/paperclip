import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AppState } from "react-native";
import * as Speech from "expo-speech";

import { getSetting, setSetting } from "@/core/preferences/appSettingsRepository";
import { saveReadingProgress } from "@/features/reader/services/readingProgressService";
import {
  isNativeAndroidTtsAvailable,
  PaperclipTts,
  type NativeTtsStateEvent,
} from "@/native/PaperclipTts";
import {
  buildTtsChunks,
  clampTtsRate,
  DEFAULT_TTS_MAX_CHUNK_LENGTH,
  fractionToChunkPosition,
  getPlaybackTimings,
  SLEEP_TIMER_OPTIONS,
  sortAndFilterVoices,
  type SleepTimerMode,
  type TtsBlockInput,
  type TtsChunk,
} from "@/utils/ttsText";

export type ActiveReaderTheme = "light" | "sepia" | "dark" | "amoled";

export type ReaderAudioTrack = {
  id: string;
  title: string;
  domain?: string;
  coverUri?: string | null;
  paragraphs: string[];
  blocks?: { text: string; blockKey?: string }[];
  isPrivate?: boolean;
  initialProgress?: number;
};

type ReaderAudioContextValue = {
  track: ReaderAudioTrack | null;
  speaking: boolean;
  speechError: boolean;
  chunks: TtsChunk[];
  currentChunkIndex: number;
  totalChunks: number;
  activeChunk: TtsChunk | null;
  progress: number;
  elapsedSec: number;
  remainingSec: number;
  totalSec: number;
  rate: number;
  voiceIdentifier: string | null;
  voices: Speech.Voice[];
  voicesLoading: boolean;
  previewingVoiceId: string | null;
  sleepTimerMode: SleepTimerMode;
  sleepTimerRemainingMs: number | null;
  readerFullscreen: boolean;
  activeReaderTheme: ActiveReaderTheme | null;
  expanded: boolean;
  deviceLocale: string;
  play: (track: ReaderAudioTrack, options?: { autoStart?: boolean }) => void;
  clear: () => void;
  togglePlayback: () => void;
  pause: () => void;
  resume: () => void;
  seekBy: (direction: -1 | 1) => void;
  seekToChunk: (index: number) => void;
  seekToFraction: (fraction: number) => void;
  setRate: (nextRate: number) => void;
  setVoice: (identifier: string | null) => void;
  refreshVoices: (force?: boolean) => Promise<void>;
  previewVoice: (voice: Speech.Voice | null) => void;
  setSleepTimer: (mode: SleepTimerMode) => void;
  setReaderFullscreen: (fullscreen: boolean) => void;
  setActiveReaderTheme: (theme: ActiveReaderTheme | null) => void;
  setExpanded: (expanded: boolean) => void;
};

const ReaderAudioContext = createContext<ReaderAudioContextValue | null>(null);

const PREVIEW_SAMPLE_TEXT = "Paperclip reads your saved articles aloud.";
const DB_PROGRESS_CHUNK_INTERVAL = 3;
const DB_PROGRESS_DELTA_THRESHOLD = 0.08;

// Module-level session cache so voices are queried & sorted ONCE, never per sheet open.
let cachedSessionVoices: Speech.Voice[] | null = null;
let inFlightVoicesLoad: Promise<Speech.Voice[]> | null = null;

function getDeviceLocale(): string {
  try {
    const resolved = Intl.DateTimeFormat().resolvedOptions().locale;
    return resolved || "en-US";
  } catch {
    return "en-US";
  }
}

async function loadVoicesOnce(force = false): Promise<Speech.Voice[]> {
  if (!force && cachedSessionVoices !== null) {
    return cachedSessionVoices;
  }
  if (!force && inFlightVoicesLoad) {
    return inFlightVoicesLoad;
  }

  const task = (async () => {
    try {
      const fetchVoices = async (): Promise<Speech.Voice[]> => {
        if (isNativeAndroidTtsAvailable()) {
          const nativeVoices = await PaperclipTts.getVoices();
          return nativeVoices as unknown as Speech.Voice[];
        }
        return await Speech.getAvailableVoicesAsync();
      };
      let available = await fetchVoices();
      // Android TTS engines frequently return [] on the very first cold-start call.
      if (!Array.isArray(available) || available.length === 0) {
        await new Promise((resolve) => setTimeout(resolve, 300));
        available = await fetchVoices();
      }
      const sorted = sortAndFilterVoices(
        Array.isArray(available) ? available : [],
        getDeviceLocale()
      );
      cachedSessionVoices = sorted;
      return sorted;
    } catch {
      return cachedSessionVoices ?? [];
    } finally {
      inFlightVoicesLoad = null;
    }
  })();

  inFlightVoicesLoad = task;
  return task;
}

function tracksEqual(a: ReaderAudioTrack | null, b: ReaderAudioTrack): boolean {
  if (!a) return false;
  if (
    a.id !== b.id ||
    a.title !== b.title ||
    (a.domain ?? "") !== (b.domain ?? "") ||
    (a.coverUri ?? "") !== (b.coverUri ?? "") ||
    Boolean(a.isPrivate) !== Boolean(b.isPrivate) ||
    a.paragraphs.length !== b.paragraphs.length
  ) {
    return false;
  }
  return a.paragraphs.every((paragraph, index) => paragraph === b.paragraphs[index]);
}

function getSpeechChunkLimit(): number {
  const platformMax = Speech.maxSpeechInputLength;
  if (typeof platformMax === "number" && Number.isFinite(platformMax) && platformMax > 120) {
    return Math.min(DEFAULT_TTS_MAX_CHUNK_LENGTH, Math.floor(platformMax * 0.85));
  }
  return DEFAULT_TTS_MAX_CHUNK_LENGTH;
}

/**
 * Holds the active TTS listening session, playback engine, voice picker,
 * sleep timer, and chunked progress sync above the router so playback and the
 * floating mini-player survive leaving the reader screen.
 */
export function ReaderAudioProvider({ children }: { children: ReactNode }) {
  const [track, setTrack] = useState<ReaderAudioTrack | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [speechError, setSpeechError] = useState(false);
  const [currentChunkIndex, setCurrentChunkIndex] = useState(0);
  const [charInChunk, setCharInChunk] = useState(0);
  const [rate, setRateState] = useState<number>(1);
  const [voiceIdentifier, setVoiceIdentifier] = useState<string | null>(null);
  const [voices, setVoices] = useState<Speech.Voice[]>(() => cachedSessionVoices ?? []);
  const [voicesLoading, setVoicesLoading] = useState(false);
  const deviceLocale = useMemo(() => getDeviceLocale(), []);
  const [previewingVoiceId, setPreviewingVoiceId] = useState<string | null>(null);
  const [sleepTimerMode, setSleepTimerMode] = useState<SleepTimerMode>("off");
  const [sleepTimerRemainingMs, setSleepTimerRemainingMs] = useState<number | null>(null);
  const [readerFullscreen, setReaderFullscreen] = useState(false);
  const [activeReaderTheme, setActiveReaderTheme] = useState<ActiveReaderTheme | null>(null);
  const [expanded, setExpanded] = useState(false);

  const trackRef = useRef<ReaderAudioTrack | null>(null);
  const speakingRef = useRef(false);
  const rateRef = useRef(1);
  const voiceRef = useRef<string | null>(null);
  const chunkIndexRef = useRef(0);
  const charInChunkRef = useRef(0);
  const sleepModeRef = useRef<SleepTimerMode>("off");
  const sleepDeadlineRef = useRef<number | null>(null);
  const playbackGenerationRef = useRef(0);
  const previewGenerationRef = useRef(0);
  const cancelledRef = useRef(false);
  const lastPersistedProgressRef = useRef(-1);
  const lastPersistedChunkRef = useRef(-1);
  const lastPersistedTrackIdRef = useRef<string | null>(null);
  const voicesLoadedRef = useRef(false);
  const nativeTrackActiveRef = useRef(false);
  const useNativeAndroidTts = useMemo(() => isNativeAndroidTtsAvailable(), []);

  trackRef.current = track;
  speakingRef.current = speaking;
  rateRef.current = rate;
  voiceRef.current = voiceIdentifier;
  sleepModeRef.current = sleepTimerMode;

  const builtChunks = useMemo(() => {
    if (!track) {
      return { chunks: [] as TtsChunk[], totalChars: 1, totalWords: 0 };
    }
    const inputs: TtsBlockInput[] =
      track.blocks && track.blocks.length > 0 ? track.blocks : track.paragraphs;
    return buildTtsChunks(inputs, getSpeechChunkLimit());
  }, [track]);

  const chunksRef = useRef(builtChunks);
  chunksRef.current = builtChunks;

  // Hydrate persisted preferred rate & voice identifier from app_settings.
  useEffect(() => {
    let active = true;
    void Promise.all([getSetting("tts_rate"), getSetting("tts_voice")])
      .then(([storedRate, storedVoice]) => {
        if (!active) return;
        if (storedRate) {
          const parsed = Number(storedRate);
          if (Number.isFinite(parsed)) {
            const clamped = clampTtsRate(parsed);
            rateRef.current = clamped;
            setRateState(clamped);
          }
        }
        if (storedVoice && storedVoice.trim()) {
          voiceRef.current = storedVoice;
          setVoiceIdentifier(storedVoice);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const persistProgressSnapshot = useCallback((force = false) => {
    const activeTrack = trackRef.current;
    const { chunks, totalChars, totalWords } = chunksRef.current;
    if (!activeTrack || chunks.length === 0) {
      return;
    }

    const timings = getPlaybackTimings(
      chunks,
      totalChars,
      totalWords,
      chunkIndexRef.current,
      charInChunkRef.current,
      rateRef.current
    );

    const sameTrack = lastPersistedTrackIdRef.current === activeTrack.id;
    const progressDelta = Math.abs(timings.progress - lastPersistedProgressRef.current);
    const chunkDelta = Math.abs(chunkIndexRef.current - lastPersistedChunkRef.current);

    if (
      !force &&
      sameTrack &&
      progressDelta < DB_PROGRESS_DELTA_THRESHOLD &&
      chunkDelta < DB_PROGRESS_CHUNK_INTERVAL
    ) {
      return;
    }

    lastPersistedTrackIdRef.current = activeTrack.id;
    lastPersistedProgressRef.current = timings.progress;
    lastPersistedChunkRef.current = chunkIndexRef.current;

    void saveReadingProgress(activeTrack.id, {
      progress: timings.progress,
      offset: 0,
      pageIndex: 0,
      mode: "scroll",
      completed: timings.progress >= 0.995,
      updatedAt: Date.now(),
    }).catch(() => undefined);
  }, []);

  const applyNativeStateSnapshot = useCallback(
    (snapshot: NativeTtsStateEvent) => {
      const sameTrack =
        Boolean(snapshot.articleId) &&
        snapshot.articleId === trackRef.current?.id;
      nativeTrackActiveRef.current =
        sameTrack &&
        (snapshot.status === "playing" || snapshot.status === "paused");

      if (sameTrack) {
        const { chunks } = chunksRef.current;
        if (chunks.length > 0) {
          if (snapshot.status === "completed") {
            const lastIdx = chunks.length - 1;
            const endChar = chunks[lastIdx]!.text.length;
            chunkIndexRef.current = lastIdx;
            charInChunkRef.current = endChar;
            setCurrentChunkIndex(lastIdx);
            setCharInChunk(endChar);
          } else {
            const clampedIdx = Math.max(
              0,
              Math.min(chunks.length - 1, snapshot.chunkIndex)
            );
            if (clampedIdx !== chunkIndexRef.current) {
              chunkIndexRef.current = clampedIdx;
              charInChunkRef.current = 0;
              setCurrentChunkIndex(clampedIdx);
              setCharInChunk(0);
            }
          }
        }
        setSpeaking(snapshot.isPlaying);
        if (snapshot.status === "error") {
          setSpeechError(true);
        } else if (snapshot.status === "playing") {
          setSpeechError(false);
        }
        if (
          snapshot.status === "paused" ||
          snapshot.status === "completed" ||
          snapshot.status === "stopped"
        ) {
          persistProgressSnapshot(true);
        }
      } else if (snapshot.status === "idle" || snapshot.status === "stopped") {
        setSpeaking(false);
      }

      setPreviewingVoiceId(snapshot.previewingVoiceId ?? null);

      const nextSleepMode = snapshot.sleepTimerMode ?? "off";
      sleepModeRef.current = nextSleepMode;
      setSleepTimerMode(nextSleepMode);
      if (
        nextSleepMode !== "off" &&
        nextSleepMode !== "end" &&
        typeof snapshot.sleepTimerRemainingMs === "number" &&
        snapshot.sleepTimerRemainingMs > 0
      ) {
        sleepDeadlineRef.current = Date.now() + snapshot.sleepTimerRemainingMs;
        setSleepTimerRemainingMs(snapshot.sleepTimerRemainingMs);
      } else {
        sleepDeadlineRef.current = null;
        setSleepTimerRemainingMs(null);
      }
    },
    [persistProgressSnapshot]
  );

  // Subscribe to native Android TTS + MediaSession events and re-sync on foreground return.
  useEffect(() => {
    if (!useNativeAndroidTts) {
      return;
    }

    const stateSub = PaperclipTts.onStateChange((event) => {
      applyNativeStateSnapshot(event);
    });
    const chunkSub = PaperclipTts.onChunkChange((event) => {
      if (!event.articleId || event.articleId !== trackRef.current?.id) {
        return;
      }
      const { chunks } = chunksRef.current;
      if (chunks.length === 0) return;
      const nextIdx = Math.max(0, Math.min(chunks.length - 1, event.chunkIndex));
      chunkIndexRef.current = nextIdx;
      charInChunkRef.current = 0;
      setCurrentChunkIndex(nextIdx);
      setCharInChunk(0);
      if (nextIdx > 0 && nextIdx % DB_PROGRESS_CHUNK_INTERVAL === 0) {
        persistProgressSnapshot(false);
      }
    });
    const errorSub = PaperclipTts.onError((event) => {
      if (event.articleId && event.articleId !== trackRef.current?.id) {
        return;
      }
      setSpeaking(false);
      setSpeechError(true);
    });

    const appStateSub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        void PaperclipTts.getPlaybackState()
          .then((snapshot) => {
            if (snapshot) {
              applyNativeStateSnapshot(snapshot);
            }
          })
          .catch(() => undefined);
      }
    });

    return () => {
      stateSub?.remove();
      chunkSub?.remove();
      errorSub?.remove();
      appStateSub.remove();
    };
  }, [applyNativeStateSnapshot, persistProgressSnapshot, useNativeAndroidTts]);

  const stopSpeechInternal = useCallback((persist = true) => {
    playbackGenerationRef.current += 1;
    previewGenerationRef.current += 1;
    cancelledRef.current = true;
    setSpeaking(false);
    setPreviewingVoiceId(null);
    if (persist) {
      persistProgressSnapshot(true);
    }
    if (useNativeAndroidTts) {
      PaperclipTts.pause();
      return;
    }
    void Speech.stop().catch(() => undefined);
  }, [persistProgressSnapshot, useNativeAndroidTts]);

  const speakFrom = useCallback(
    (index: number, startChar: number, generation: number) => {
      const { chunks } = chunksRef.current;
      if (cancelledRef.current || generation !== playbackGenerationRef.current) {
        return;
      }

      if (chunks.length === 0 || index >= chunks.length) {
        chunkIndexRef.current = Math.max(0, chunks.length - 1);
        charInChunkRef.current = chunks[chunkIndexRef.current]?.text.length ?? 0;
        setCurrentChunkIndex(chunkIndexRef.current);
        setCharInChunk(charInChunkRef.current);
        setSpeaking(false);
        persistProgressSnapshot(true);

        if (sleepModeRef.current === "end") {
          sleepDeadlineRef.current = null;
          setSleepTimerMode("off");
          setSleepTimerRemainingMs(null);
        }
        return;
      }

      const safeIndex = Math.max(0, Math.min(chunks.length - 1, index));
      const chunk = chunks[safeIndex];
      const safeStartChar = Math.max(0, Math.min(Math.max(0, chunk.text.length - 1), startChar));
      const utteranceText = chunk.text.slice(safeStartChar);

      chunkIndexRef.current = safeIndex;
      charInChunkRef.current = safeStartChar;
      setCurrentChunkIndex(safeIndex);
      setCharInChunk(safeStartChar);

      if (safeIndex > 0 && safeIndex % DB_PROGRESS_CHUNK_INTERVAL === 0) {
        persistProgressSnapshot(false);
      }

      if (!utteranceText.trim()) {
        speakFrom(safeIndex + 1, 0, generation);
        return;
      }

      try {
        const options: Speech.SpeechOptions = {
          rate: rateRef.current,
          ...(voiceRef.current ? { voice: voiceRef.current } : {}),
          onBoundary: (event: { charIndex: number; charLength: number }) => {
            if (generation !== playbackGenerationRef.current) return;
            const nextChar = Math.min(
              chunk.text.length,
              safeStartChar + Math.max(0, event.charIndex ?? 0)
            );
            charInChunkRef.current = nextChar;
            setCharInChunk(nextChar);
          },
          onDone: () => {
            if (generation !== playbackGenerationRef.current) return;
            charInChunkRef.current = 0;
            speakFrom(safeIndex + 1, 0, generation);
          },
          onStopped: () => {
            if (generation !== playbackGenerationRef.current) return;
            setSpeaking(false);
          },
          onError: () => {
            if (generation !== playbackGenerationRef.current) return;
            setSpeaking(false);
            setSpeechError(true);
          },
        };
        Speech.speak(utteranceText, options);
      } catch {
        setSpeaking(false);
        setSpeechError(true);
      }
    },
    [persistProgressSnapshot]
  );

  const startFrom = useCallback(
    (index: number, startChar = 0) => {
      if (useNativeAndroidTts) {
        const activeTrack = trackRef.current;
        const { chunks } = chunksRef.current;
        if (!activeTrack || chunks.length === 0) return;
        setSpeechError(false);
        setPreviewingVoiceId(null);
        setSpeaking(true);
        const safeIndex = Math.max(0, Math.min(chunks.length - 1, index));
        chunkIndexRef.current = safeIndex;
        charInChunkRef.current = 0;
        setCurrentChunkIndex(safeIndex);
        setCharInChunk(0);
        void PaperclipTts.ensureNotificationPermissionOnce();
        if (nativeTrackActiveRef.current) {
          PaperclipTts.seekToChunk(safeIndex);
          PaperclipTts.resume();
        } else {
          nativeTrackActiveRef.current = true;
          PaperclipTts.playArticle({
            articleId: activeTrack.id,
            title: activeTrack.title,
            domain: activeTrack.domain ?? "",
            coverUrl: activeTrack.isPrivate ? null : activeTrack.coverUri ?? null,
            isPrivate: Boolean(activeTrack.isPrivate),
            chunks: chunks.map((chunk) => chunk.text),
            startIndex: safeIndex,
            rate: rateRef.current,
            voiceId: voiceRef.current,
            autoStart: true,
          });
        }
        return;
      }

      setSpeechError(false);
      setPreviewingVoiceId(null);
      previewGenerationRef.current += 1;
      playbackGenerationRef.current += 1;
      const generation = playbackGenerationRef.current;
      cancelledRef.current = false;
      setSpeaking(true);

      void Speech.stop()
        .catch(() => undefined)
        .then(() => {
          if (generation !== playbackGenerationRef.current || cancelledRef.current) {
            return;
          }
          speakFrom(index, startChar, generation);
        });
    },
    [speakFrom, useNativeAndroidTts]
  );

  const pause = useCallback(() => {
    stopSpeechInternal(true);
  }, [stopSpeechInternal]);

  const resume = useCallback(() => {
    const { chunks } = chunksRef.current;
    if (chunks.length === 0) return;

    const lastIdx = chunks.length - 1;
    const atEnd =
      chunkIndexRef.current >= lastIdx &&
      charInChunkRef.current >= (chunks[lastIdx]?.text.length ?? 0);

    if (atEnd) {
      chunkIndexRef.current = 0;
      charInChunkRef.current = 0;
      setCurrentChunkIndex(0);
      setCharInChunk(0);
    }

    startFrom(chunkIndexRef.current, charInChunkRef.current);
  }, [startFrom]);

  const togglePlayback = useCallback(() => {
    if (speakingRef.current) {
      pause();
    } else {
      resume();
    }
  }, [pause, resume]);

  const jumpTo = useCallback(
    (index: number, startChar = 0) => {
      const { chunks } = chunksRef.current;
      if (chunks.length === 0) return;
      const nextIndex = Math.max(0, Math.min(chunks.length - 1, index));
      const nextChar = Math.max(
        0,
        Math.min(Math.max(0, chunks[nextIndex].text.length - 1), startChar)
      );
      chunkIndexRef.current = nextIndex;
      charInChunkRef.current = nextChar;
      setCurrentChunkIndex(nextIndex);
      setCharInChunk(nextChar);

      if (useNativeAndroidTts) {
        if (nativeTrackActiveRef.current) {
          PaperclipTts.seekToChunk(nextIndex);
          if (speakingRef.current) {
            PaperclipTts.resume();
          }
        } else if (speakingRef.current) {
          startFrom(nextIndex, 0);
        } else {
          persistProgressSnapshot(false);
        }
        return;
      }

      if (speakingRef.current) {
        startFrom(nextIndex, nextChar);
      } else {
        persistProgressSnapshot(false);
      }
    },
    [persistProgressSnapshot, startFrom, useNativeAndroidTts]
  );

  const seekBy = useCallback(
    (direction: -1 | 1) => {
      jumpTo(chunkIndexRef.current + direction, 0);
    },
    [jumpTo]
  );

  const seekToChunk = useCallback(
    (index: number) => {
      jumpTo(index, 0);
    },
    [jumpTo]
  );

  const seekToFraction = useCallback(
    (fraction: number) => {
      const { chunks, totalChars } = chunksRef.current;
      const pos = fractionToChunkPosition(chunks, totalChars, fraction);
      jumpTo(pos.chunkIndex, pos.charOffsetInChunk);
    },
    [jumpTo]
  );

  const setRate = useCallback(
    (nextRate: number) => {
      const clamped = clampTtsRate(nextRate);
      rateRef.current = clamped;
      setRateState(clamped);
      void setSetting("tts_rate", String(clamped)).catch(() => undefined);

      if (useNativeAndroidTts) {
        PaperclipTts.setRate(clamped);
        return;
      }

      if (speakingRef.current) {
        startFrom(chunkIndexRef.current, charInChunkRef.current);
      }
    },
    [startFrom, useNativeAndroidTts]
  );

  const setVoice = useCallback(
    (identifier: string | null) => {
      const normalized = identifier && identifier.trim() ? identifier.trim() : null;
      voiceRef.current = normalized;
      setVoiceIdentifier(normalized);
      void setSetting("tts_voice", normalized ?? "").catch(() => undefined);

      if (useNativeAndroidTts) {
        PaperclipTts.setVoice(normalized);
        return;
      }

      if (speakingRef.current) {
        startFrom(chunkIndexRef.current, charInChunkRef.current);
      }
    },
    [startFrom, useNativeAndroidTts]
  );

  const refreshVoices = useCallback(async (force = false) => {
    if (!force && cachedSessionVoices !== null) {
      setVoices(cachedSessionVoices);
      voicesLoadedRef.current = true;
      return;
    }
    setVoicesLoading(true);
    try {
      const sorted = await loadVoicesOnce(force);
      setVoices(sorted);
      voicesLoadedRef.current = true;
    } finally {
      setVoicesLoading(false);
    }
  }, []);

  // Pre-warm and cache voices once after TTS provider mounts so Voice Picker opens instantaneously.
  useEffect(() => {
    if (cachedSessionVoices !== null) {
      voicesLoadedRef.current = true;
      return;
    }
    let active = true;
    const timer = setTimeout(() => {
      void loadVoicesOnce(false).then((sorted) => {
        if (active) {
          setVoices(sorted);
          voicesLoadedRef.current = true;
        }
      });
    }, 350);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);

  const previewVoice = useCallback((voice: Speech.Voice | null) => {
    const targetId = voice?.identifier ?? "__default__";
    if (useNativeAndroidTts) {
      if (speakingRef.current) {
        setSpeaking(false);
      }
      setPreviewingVoiceId(targetId);
      PaperclipTts.previewVoice(
        PREVIEW_SAMPLE_TEXT,
        voice?.identifier ?? null,
        rateRef.current
      );
      return;
    }

    // Pause active article playback cleanly without changing its position.
    if (speakingRef.current) {
      playbackGenerationRef.current += 1;
      cancelledRef.current = true;
      setSpeaking(false);
    }
    previewGenerationRef.current += 1;
    const gen = previewGenerationRef.current;
    setPreviewingVoiceId(targetId);

    void Speech.stop()
      .catch(() => undefined)
      .then(() => {
        if (gen !== previewGenerationRef.current) return;
        try {
          Speech.speak(PREVIEW_SAMPLE_TEXT, {
            rate: rateRef.current,
            ...(voice?.identifier ? { voice: voice.identifier } : {}),
            onDone: () => {
              if (gen === previewGenerationRef.current) {
                setPreviewingVoiceId(null);
              }
            },
            onStopped: () => {
              if (gen === previewGenerationRef.current) {
                setPreviewingVoiceId(null);
              }
            },
            onError: () => {
              if (gen === previewGenerationRef.current) {
                setPreviewingVoiceId(null);
              }
            },
          });
        } catch {
          setPreviewingVoiceId(null);
        }
      });
  }, [useNativeAndroidTts]);

  const setSleepTimer = useCallback((mode: SleepTimerMode) => {
    sleepModeRef.current = mode;
    setSleepTimerMode(mode);
    const option = SLEEP_TIMER_OPTIONS.find((item) => item.mode === mode);
    if (!option || option.durationMs === null) {
      sleepDeadlineRef.current = null;
      setSleepTimerRemainingMs(null);
      if (useNativeAndroidTts) {
        PaperclipTts.setSleepTimer(mode, null);
      }
      return;
    }
    sleepDeadlineRef.current = Date.now() + option.durationMs;
    setSleepTimerRemainingMs(option.durationMs);
    if (useNativeAndroidTts) {
      PaperclipTts.setSleepTimer(mode, option.durationMs);
    }
  }, [useNativeAndroidTts]);

  // Sleep timer live countdown tick.
  useEffect(() => {
    if (
      sleepTimerMode === "off" ||
      sleepTimerMode === "end" ||
      sleepDeadlineRef.current === null
    ) {
      return;
    }
    const timer = setInterval(() => {
      const deadline = sleepDeadlineRef.current;
      if (deadline === null) {
        return;
      }
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        sleepDeadlineRef.current = null;
        setSleepTimerRemainingMs(null);
        setSleepTimerMode("off");
        if (!useNativeAndroidTts) {
          stopSpeechInternal(true);
        }
        return;
      }
      setSleepTimerRemainingMs(remaining);
    }, 1000);
    return () => clearInterval(timer);
  }, [sleepTimerMode, stopSpeechInternal, useNativeAndroidTts]);

  const play = useCallback(
    (next: ReaderAudioTrack, options?: { autoStart?: boolean }) => {
      const same = tracksEqual(trackRef.current, next);
      if (same) {
        if (options?.autoStart !== false && !speakingRef.current) {
          resume();
        }
        return;
      }

      stopSpeechInternal(Boolean(trackRef.current));
      nativeTrackActiveRef.current = false;
      setSpeechError(false);

      const inputs: TtsBlockInput[] =
        next.blocks && next.blocks.length > 0 ? next.blocks : next.paragraphs;
      const nextBuilt = buildTtsChunks(inputs, getSpeechChunkLimit());

      trackRef.current = next;
      chunksRef.current = nextBuilt;
      lastPersistedTrackIdRef.current = null;
      lastPersistedProgressRef.current = -1;
      lastPersistedChunkRef.current = -1;

      const startPos =
        typeof next.initialProgress === "number" &&
        next.initialProgress > 0.01 &&
        next.initialProgress < 0.98
          ? fractionToChunkPosition(
              nextBuilt.chunks,
              nextBuilt.totalChars,
              next.initialProgress
            )
          : { chunkIndex: 0, charOffsetInChunk: 0 };

      chunkIndexRef.current = startPos.chunkIndex;
      charInChunkRef.current = startPos.charOffsetInChunk;
      setCurrentChunkIndex(startPos.chunkIndex);
      setCharInChunk(startPos.charOffsetInChunk);
      setTrack(next);

      if (!voicesLoadedRef.current) {
        void refreshVoices();
      }

      if (options?.autoStart !== false && nextBuilt.chunks.length > 0) {
        startFrom(startPos.chunkIndex, startPos.charOffsetInChunk);
      }
    },
    [refreshVoices, resume, startFrom, stopSpeechInternal]
  );

  const clear = useCallback(() => {
    if (useNativeAndroidTts) {
      persistProgressSnapshot(true);
      nativeTrackActiveRef.current = false;
      setSpeaking(false);
      setPreviewingVoiceId(null);
      PaperclipTts.stop();
    } else {
      stopSpeechInternal(true);
    }
    setExpanded(false);
    setSleepTimerMode("off");
    setSleepTimerRemainingMs(null);
    sleepDeadlineRef.current = null;
    setTrack(null);
    trackRef.current = null;
    chunkIndexRef.current = 0;
    charInChunkRef.current = 0;
    setCurrentChunkIndex(0);
    setCharInChunk(0);
    setSpeechError(false);
  }, [persistProgressSnapshot, stopSpeechInternal, useNativeAndroidTts]);

  // Stop speech and flush reading progress cleanly when unmounted.
  useEffect(() => {
    return () => {
      playbackGenerationRef.current += 1;
      previewGenerationRef.current += 1;
      cancelledRef.current = true;
      persistProgressSnapshot(true);
      if (!useNativeAndroidTts) {
        void Speech.stop().catch(() => undefined);
      }
    };
  }, [persistProgressSnapshot, useNativeAndroidTts]);

  const timings = useMemo(
    () =>
      getPlaybackTimings(
        builtChunks.chunks,
        builtChunks.totalChars,
        builtChunks.totalWords,
        currentChunkIndex,
        charInChunk,
        rate
      ),
    [builtChunks, charInChunk, currentChunkIndex, rate]
  );

  const activeChunk =
    builtChunks.chunks[
      Math.max(0, Math.min(builtChunks.chunks.length - 1, currentChunkIndex))
    ] ?? null;

  const value = useMemo<ReaderAudioContextValue>(
    () => ({
      track,
      speaking,
      speechError,
      chunks: builtChunks.chunks,
      currentChunkIndex,
      totalChunks: builtChunks.chunks.length,
      activeChunk,
      progress: timings.progress,
      elapsedSec: timings.elapsedSec,
      remainingSec: timings.remainingSec,
      totalSec: timings.totalSec,
      rate,
      voiceIdentifier,
      voices,
      voicesLoading,
      previewingVoiceId,
      sleepTimerMode,
      sleepTimerRemainingMs,
      readerFullscreen,
      activeReaderTheme,
      expanded,
      deviceLocale,
      play,
      clear,
      togglePlayback,
      pause,
      resume,
      seekBy,
      seekToChunk,
      seekToFraction,
      setRate,
      setVoice,
      refreshVoices,
      previewVoice,
      setSleepTimer,
      setReaderFullscreen,
      setActiveReaderTheme,
      setExpanded,
    }),
    [
      activeChunk,
      activeReaderTheme,
      builtChunks.chunks,
      clear,
      currentChunkIndex,
      deviceLocale,
      expanded,
      pause,
      play,
      previewVoice,
      previewingVoiceId,
      rate,
      readerFullscreen,
      refreshVoices,
      resume,
      seekBy,
      seekToChunk,
      seekToFraction,
      setRate,
      setSleepTimer,
      setVoice,
      sleepTimerMode,
      sleepTimerRemainingMs,
      speaking,
      speechError,
      timings.elapsedSec,
      timings.progress,
      timings.remainingSec,
      timings.totalSec,
      togglePlayback,
      track,
      voiceIdentifier,
      voices,
      voicesLoading,
    ]
  );

  return (
    <ReaderAudioContext.Provider value={value}>
      {children}
    </ReaderAudioContext.Provider>
  );
}

export function useReaderAudio(): ReaderAudioContextValue {
  const value = useContext(ReaderAudioContext);
  if (!value) {
    throw new Error("useReaderAudio must be used inside ReaderAudioProvider.");
  }
  return value;
}

/**
 * Bottom spacing screens should reserve while the mini player is visible.
 */
export function useReaderAudioInset(): number {
  const { track } = useReaderAudio();
  return track ? 76 : 0;
}
