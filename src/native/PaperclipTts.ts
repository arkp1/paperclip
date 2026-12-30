import {
  NativeEventEmitter,
  NativeModules,
  PermissionsAndroid,
  Platform,
  type EmitterSubscription,
} from "react-native";

import type { SleepTimerMode } from "@/utils/ttsText";

export type NativeTtsVoice = {
  identifier: string;
  name: string;
  language: string;
  quality: string;
};

export type NativeTtsPlayConfig = {
  articleId: string;
  title: string;
  domain?: string;
  coverUrl?: string | null;
  isPrivate?: boolean;
  chunks: string[];
  startIndex: number;
  rate: number;
  voiceId?: string | null;
  autoStart?: boolean;
};

export type NativeTtsStatus =
  | "idle"
  | "playing"
  | "paused"
  | "completed"
  | "stopped"
  | "error";

export type NativeTtsStateEvent = {
  articleId: string | null;
  isPlaying: boolean;
  status: NativeTtsStatus;
  chunkIndex: number;
  totalChunks: number;
  rate: number;
  voiceId: string | null;
  sleepTimerMode: SleepTimerMode;
  sleepTimerRemainingMs: number | null;
  previewingVoiceId: string | null;
  reason?: string | null;
};

export type NativeTtsChunkEvent = {
  articleId: string | null;
  chunkIndex: number;
  totalChunks: number;
};

export type NativeTtsErrorEvent = {
  articleId: string | null;
  message: string;
};

type PaperclipTtsNativeSpec = {
  playArticle(config: NativeTtsPlayConfig): void;
  pause(): void;
  resume(): void;
  stop(): void;
  seekToChunk(index: number): void;
  setRate(rate: number): void;
  setVoice(voiceId: string | null): void;
  setSleepTimer(mode: SleepTimerMode, durationMs: number): void;
  previewVoice(sampleText: string, voiceId: string | null, rate: number): void;
  getVoices(): Promise<NativeTtsVoice[]>;
  getPlaybackState(): Promise<NativeTtsStateEvent>;
};

const EVENT_STATE = "paperclipTtsState";
const EVENT_CHUNK = "paperclipTtsChunk";
const EVENT_ERROR = "paperclipTtsError";

let notificationPermissionRequested = false;
let emitterInstance: NativeEventEmitter | null = null;

function getNativeModule(): PaperclipTtsNativeSpec | null {
  if (Platform.OS !== "android") {
    return null;
  }
  const mod = NativeModules.PaperclipTts as PaperclipTtsNativeSpec | undefined;
  return mod ?? null;
}

function getEmitter(): NativeEventEmitter | null {
  const mod = getNativeModule();
  if (!mod) {
    return null;
  }
  if (!emitterInstance) {
    emitterInstance = new NativeEventEmitter(
      NativeModules.PaperclipTts
    );
  }
  return emitterInstance;
}

export function isNativeAndroidTtsAvailable(): boolean {
  return getNativeModule() !== null;
}

/**
 * Gracefully requests Android 13+ POST_NOTIFICATIONS once before starting
 * playback. Denying it never blocks or crashes audio playback.
 */
export async function ensureTtsNotificationPermissionOnce(): Promise<void> {
  if (Platform.OS !== "android" || notificationPermissionRequested) {
    return;
  }
  notificationPermissionRequested = true;
  const apiLevel =
    typeof Platform.Version === "number"
      ? Platform.Version
      : Number.parseInt(String(Platform.Version), 10);
  if (!Number.isFinite(apiLevel) || apiLevel < 33) {
    return;
  }
  const permission = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
  if (!permission) {
    return;
  }
  try {
    const granted = await PermissionsAndroid.check(permission);
    if (!granted) {
      await PermissionsAndroid.request(permission);
    }
  } catch {
    // Non-blocking: playback continues cleanly without notification permission.
  }
}

export const PaperclipTts = {
  isAvailable: isNativeAndroidTtsAvailable,
  ensureNotificationPermissionOnce: ensureTtsNotificationPermissionOnce,

  playArticle(config: NativeTtsPlayConfig): void {
    getNativeModule()?.playArticle(config);
  },

  pause(): void {
    getNativeModule()?.pause();
  },

  resume(): void {
    getNativeModule()?.resume();
  },

  stop(): void {
    getNativeModule()?.stop();
  },

  seekToChunk(index: number): void {
    getNativeModule()?.seekToChunk(index);
  },

  setRate(rate: number): void {
    getNativeModule()?.setRate(rate);
  },

  setVoice(voiceId: string | null): void {
    getNativeModule()?.setVoice(voiceId);
  },

  setSleepTimer(mode: SleepTimerMode, durationMs: number | null): void {
    getNativeModule()?.setSleepTimer(mode, durationMs ?? 0);
  },

  previewVoice(sampleText: string, voiceId: string | null, rate: number): void {
    getNativeModule()?.previewVoice(sampleText, voiceId, rate);
  },

  async getVoices(): Promise<NativeTtsVoice[]> {
    const mod = getNativeModule();
    if (!mod) {
      return [];
    }
    const voices = await mod.getVoices();
    return Array.isArray(voices) ? voices : [];
  },

  async getPlaybackState(): Promise<NativeTtsStateEvent | null> {
    const mod = getNativeModule();
    if (!mod) {
      return null;
    }
    return await mod.getPlaybackState();
  },

  onStateChange(
    listener: (event: NativeTtsStateEvent) => void
  ): EmitterSubscription | null {
    return (
      getEmitter()?.addListener(EVENT_STATE, (event) => {
        listener(event as NativeTtsStateEvent);
      }) ?? null
    );
  },

  onChunkChange(
    listener: (event: NativeTtsChunkEvent) => void
  ): EmitterSubscription | null {
    return (
      getEmitter()?.addListener(EVENT_CHUNK, (event) => {
        listener(event as NativeTtsChunkEvent);
      }) ?? null
    );
  },

  onError(
    listener: (event: NativeTtsErrorEvent) => void
  ): EmitterSubscription | null {
    return (
      getEmitter()?.addListener(EVENT_ERROR, (event) => {
        listener(event as NativeTtsErrorEvent);
      }) ?? null
    );
  },
};
