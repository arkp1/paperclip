import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

test("PaperclipTtsService implements foreground MediaSession, utteranceToken guard, AudioFocus, noisy receiver, sleep timer, and private masking", () => {
  const serviceSrc = readFileSync(
    new URL(
      "../android/app/src/main/java/com/arkp/paperclip/PaperclipTtsService.kt",
      import.meta.url
    ),
    "utf8"
  );

  // Immediate foreground promotion in onStartCommand with mediaPlayback type.
  assert.match(serviceSrc, /override fun onStartCommand[\s\S]{0,300}promoteToForeground\(buildNotification\(\)\)/);
  assert.match(serviceSrc, /ServiceInfo\.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK/);
  assert.match(serviceSrc, /CHANNEL_ID = "paperclip_tts_playback"/);

  // Monotonic utteranceToken guards all UtteranceProgressListener callbacks.
  assert.match(serviceSrc, /private val utteranceToken = AtomicLong\(0L\)/);
  assert.match(serviceSrc, /if \(utteranceId != expected\) return/);
  assert.match(serviceSrc, /if \(utteranceId != currentUtteranceId\(\)\) return@post/);

  // Audio focus & becoming noisy receiver.
  assert.match(serviceSrc, /AudioManager\.AUDIOFOCUS_LOSS/);
  assert.match(serviceSrc, /AudioManager\.AUDIOFOCUS_LOSS_TRANSIENT/);
  assert.match(serviceSrc, /AudioManager\.AUDIOFOCUS_GAIN/);
  assert.match(serviceSrc, /pausedByTransientFocusLoss = true/);
  assert.match(serviceSrc, /AudioManager\.ACTION_AUDIO_BECOMING_NOISY/);

  // Private Vault lock-screen masking: never exposes real title, domain, or cover art.
  assert.match(serviceSrc, /if \(isPrivate\) "Private article" else title/);
  assert.match(serviceSrc, /if \(isPrivate\) "Paperclip" else domain/);
  assert.match(serviceSrc, /if \(isPrivate\) null else payload\.coverUrl/);
  assert.match(serviceSrc, /NotificationCompat\.VISIBILITY_PRIVATE/);
  assert.match(serviceSrc, /setPublicVersion\(publicNotification\)/);

  // Native MediaSession actions including seek.
  for (const action of [
    "ACTION_PLAY",
    "ACTION_PAUSE",
    "ACTION_PLAY_PAUSE",
    "ACTION_SKIP_TO_PREVIOUS",
    "ACTION_SKIP_TO_NEXT",
    "ACTION_STOP",
    "ACTION_SEEK_TO",
  ]) {
    assert.match(serviceSrc, new RegExp(action));
  }

  // Native sleep timer survives screen-off via SystemClock.elapsedRealtime + mainHandler.
  assert.match(serviceSrc, /SystemClock\.elapsedRealtime\(\) \+ durationMs/);
  assert.match(serviceSrc, /sleepTimerMode == "end" && currentIndex >= chunks\.lastIndex/);

  // Cover art downsampling cap (prevents TransactionTooLargeException).
  assert.match(serviceSrc, /MAX_COVER_PX = 256/);
});

test("Manifest, build.gradle, ProGuard, and MainApplication wire PaperclipTts properly", () => {
  const gradleSrc = readFileSync(
    new URL("../android/app/build.gradle", import.meta.url),
    "utf8"
  );
  assert.match(gradleSrc, /implementation\("androidx\.media:media:1\.7\.0"\)/);

  const manifestSrc = readFileSync(
    new URL("../android/app/src/main/AndroidManifest.xml", import.meta.url),
    "utf8"
  );
  assert.match(manifestSrc, /android\.permission\.FOREGROUND_SERVICE"/);
  assert.match(manifestSrc, /android\.permission\.FOREGROUND_SERVICE_MEDIA_PLAYBACK"/);
  assert.match(manifestSrc, /android\.permission\.POST_NOTIFICATIONS"/);
  assert.match(
    manifestSrc,
    /<service android:name="\.PaperclipTtsService" android:exported="false" android:foregroundServiceType="mediaPlayback"\/>/
  );

  const proguardSrc = readFileSync(
    new URL("../android/app/proguard-rules.pro", import.meta.url),
    "utf8"
  );
  assert.match(proguardSrc, /PaperclipTtsService/);
  assert.match(proguardSrc, /PaperclipTtsModule/);
  assert.match(proguardSrc, /PaperclipTtsPackage/);

  const mainAppSrc = readFileSync(
    new URL(
      "../android/app/src/main/java/com/arkp/paperclip/MainApplication.kt",
      import.meta.url
    ),
    "utf8"
  );
  assert.match(mainAppSrc, /add\(PaperclipTtsPackage\(\)\)/);
});

test("JS bridge and ReaderAudioProvider route Android exclusively through PaperclipTts and sync on AppState active", () => {
  const bridgeSrc = readFileSync(
    new URL("../src/native/PaperclipTts.ts", import.meta.url),
    "utf8"
  );
  assert.match(bridgeSrc, /POST_NOTIFICATIONS/);
  assert.match(bridgeSrc, /paperclipTtsState/);
  assert.match(bridgeSrc, /paperclipTtsChunk/);
  assert.match(bridgeSrc, /paperclipTtsError/);
  assert.match(bridgeSrc, /getPlaybackState/);

  const providerSrc = readFileSync(
    new URL(
      "../src/features/reader/audio/ReaderAudioProvider.tsx",
      import.meta.url
    ),
    "utf8"
  );
  assert.match(providerSrc, /isNativeAndroidTtsAvailable/);
  assert.match(providerSrc, /PaperclipTts\.playArticle/);
  assert.match(providerSrc, /PaperclipTts\.getPlaybackState/);
  assert.match(providerSrc, /AppState\.addEventListener\("change"/);
  assert.match(providerSrc, /activeTrack\.isPrivate \? null : activeTrack\.coverUri/);
  assert.match(providerSrc, /if \(useNativeAndroidTts\) \{\s*PaperclipTts\.setRate\(clamped\);\s*return;\s*\}/);
  assert.match(providerSrc, /if \(useNativeAndroidTts\) \{\s*PaperclipTts\.setVoice\(normalized\);\s*return;\s*\}/);
  assert.match(providerSrc, /if \(useNativeAndroidTts\) \{\s*PaperclipTts\.pause\(\);\s*return;\s*\}/);
});
