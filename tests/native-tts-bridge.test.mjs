import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { buildTtsChunks } from "../src/utils/ttsText.ts";

const require = createRequire(import.meta.url);

test("PaperclipTtsService template implements foreground MediaSession, utteranceToken guard, AudioFocus, noisy receiver, sleep timer, and private masking", () => {
  const serviceSrc = readFileSync(
    new URL(
      "../plugins/android/tts/PaperclipTtsService.kt",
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

  const moduleSrc = readFileSync(
    new URL("../plugins/android/tts/PaperclipTtsModule.kt", import.meta.url),
    "utf8"
  );
  const pkgSrc = readFileSync(
    new URL("../plugins/android/tts/PaperclipTtsPackage.kt", import.meta.url),
    "utf8"
  );
  assert.match(moduleSrc, /class PaperclipTtsModule/);
  assert.match(pkgSrc, /class PaperclipTtsPackage/);
});

test("withPaperclipTts config plugin mutates manifest, build.gradle, MainApplication, and copies Kotlin templates idempotently", async () => {
  const withPaperclipTts = require("../plugins/withPaperclipTts.js");
  const config = withPaperclipTts({
    name: "Paperclip",
    slug: "paperclip",
    android: { package: "com.arkp.paperclip" },
  });

  // 1. AndroidManifest mod must preserve the manifest root object while adding permissions & service.
  const manifestMod = {
    modResults: {
      manifest: {
        application: [{ $: { "android:name": ".MainApplication" } }],
      },
    },
  };
  const manifestOut = await config.mods.android.manifest(manifestMod);
  assert.ok(manifestOut.modResults.manifest, "manifest root must be preserved");
  const perms = (manifestOut.modResults.manifest["uses-permission"] ?? []).map(
    (entry) => entry.$?.["android:name"]
  );
  assert.ok(perms.includes("android.permission.FOREGROUND_SERVICE"));
  assert.ok(perms.includes("android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK"));
  assert.ok(perms.includes("android.permission.POST_NOTIFICATIONS"));
  const services = manifestOut.modResults.manifest.application[0].service ?? [];
  assert.equal(services.length, 1);
  assert.equal(services[0].$["android:name"], ".PaperclipTtsService");
  assert.equal(services[0].$["android:exported"], "false");
  assert.equal(services[0].$["android:foregroundServiceType"], "mediaPlayback");

  // Idempotent on second run.
  const manifestOut2 = await config.mods.android.manifest(manifestOut);
  assert.equal(
    manifestOut2.modResults.manifest.application[0].service.length,
    1
  );

  // 2. app/build.gradle mod adds androidx.media:media:1.7.0 once.
  const gradleMod = {
    modResults: {
      contents:
        'dependencies {\n    implementation("com.facebook.react:react-android")\n}\n',
    },
  };
  const gradleOut = await config.mods.android.appBuildGradle(gradleMod);
  assert.match(
    gradleOut.modResults.contents,
    /implementation\("androidx\.media:media:1\.7\.0"\)/
  );
  const gradleOut2 = await config.mods.android.appBuildGradle(gradleOut);
  assert.equal(
    (gradleOut2.modResults.contents.match(/androidx\.media:media:/g) ?? [])
      .length,
    1
  );

  // 3. MainApplication mod registers PaperclipTtsPackage() once.
  const mainAppMod = {
    modResults: {
      contents:
        "PackageList(this).packages.apply {\n  // add(MyReactNativePackage())\n}\n",
    },
  };
  const mainAppOut = await config.mods.android.mainApplication(mainAppMod);
  assert.match(mainAppOut.modResults.contents, /add\(PaperclipTtsPackage\(\)\)/);
  const mainAppOut2 = await config.mods.android.mainApplication(mainAppOut);
  assert.equal(
    (mainAppOut2.modResults.contents.match(/PaperclipTtsPackage\(\)/g) ?? [])
      .length,
    1
  );

  // 4. Dangerous mod copies committed Kotlin templates into a disposable platform dir.
  const tmpDir = mkdtempSync(path.join(tmpdir(), "paperclip-tts-plugin-"));
  try {
    await config.mods.android.dangerous({
      android: { package: "com.arkp.paperclip" },
      modRequest: { platformProjectRoot: tmpDir },
    });
    const outDir = path.join(
      tmpDir,
      "app",
      "src",
      "main",
      "java",
      "com",
      "arkp",
      "paperclip"
    );
    assert.match(
      readFileSync(path.join(outDir, "PaperclipTtsService.kt"), "utf8"),
      /class PaperclipTtsService/
    );
    assert.match(
      readFileSync(path.join(outDir, "PaperclipTtsModule.kt"), "utf8"),
      /class PaperclipTtsModule/
    );
    assert.match(
      readFileSync(path.join(outDir, "PaperclipTtsPackage.kt"), "utf8"),
      /class PaperclipTtsPackage/
    );
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("JS bridge, ReaderAudioProvider, and unspaced CJK chunking guards", () => {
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
  assert.match(providerSrc, /if \(snapshot\.status === "completed"\)/);
  assert.match(providerSrc, /if \(useNativeAndroidTts\) \{\s*PaperclipTts\.setRate\(clamped\);\s*return;\s*\}/);
  assert.match(providerSrc, /if \(useNativeAndroidTts\) \{\s*PaperclipTts\.setVoice\(normalized\);\s*return;\s*\}/);
  assert.match(providerSrc, /if \(useNativeAndroidTts\) \{\s*PaperclipTts\.pause\(\);\s*return;\s*\}/);

  // Oversized unspaced CJK text must respect chunk limit (never exceed maxLength).
  const cjk = "这是一段没有空格的中文内容".repeat(400);
  const built = buildTtsChunks([cjk], 340);
  assert.ok(built.chunks.length > 1);
  for (const chunk of built.chunks) {
    assert.ok(
      chunk.text.length <= 340,
      `chunk exceeded 340 chars: ${chunk.text.length}`
    );
  }
  assert.equal(built.chunks.map((c) => c.text).join(""), cjk);
});
