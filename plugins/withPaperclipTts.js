const fs = require("node:fs");
const path = require("node:path");
const {
  AndroidConfig,
  withAndroidManifest,
  withAppBuildGradle,
  withDangerousMod,
  withMainApplication,
} = require("expo/config-plugins");

const TTS_FILES = [
  "PaperclipTtsModule.kt",
  "PaperclipTtsPackage.kt",
  "PaperclipTtsService.kt",
];

const TTS_PERMISSIONS = [
  "android.permission.FOREGROUND_SERVICE",
  "android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK",
  "android.permission.POST_NOTIFICATIONS",
];

const MEDIA_DEP = '    implementation("androidx.media:media:1.7.0")';

/**
 * Ensures the native Android TextToSpeech + MediaSession foreground service
 * files, package registration, manifest service/permissions, and
 * `androidx.media:media` dependency are present after `expo prebuild`.
 */
function withPaperclipTts(config) {
  config = withAndroidManifest(config, (mod) => {
    mod.modResults = AndroidConfig.Permissions.ensurePermissions(
      mod.modResults,
      TTS_PERMISSIONS
    );

    const mainApp = AndroidConfig.Manifest.getMainApplication(mod.modResults);
    if (!mainApp) {
      return mod;
    }
    mainApp.service = mainApp.service ?? [];

    const existing = mainApp.service.find(
      (svc) => svc.$?.["android:name"] === ".PaperclipTtsService"
    );
    if (existing) {
      existing.$["android:exported"] = "false";
      existing.$["android:foregroundServiceType"] = "mediaPlayback";
    } else {
      mainApp.service.push({
        $: {
          "android:name": ".PaperclipTtsService",
          "android:exported": "false",
          "android:foregroundServiceType": "mediaPlayback",
        },
      });
    }
    return mod;
  });

  config = withAppBuildGradle(config, (mod) => {
    const contents = mod.modResults.contents;
    if (contents.includes("androidx.media:media:")) {
      return mod;
    }

    const rnImpl = 'implementation("com.facebook.react:react-android")';
    if (contents.includes(rnImpl)) {
      mod.modResults.contents = contents.replace(
        rnImpl,
        `${rnImpl}\n${MEDIA_DEP}`
      );
      return mod;
    }

    const depsMatch = contents.match(/dependencies\s*\{/);
    if (depsMatch) {
      mod.modResults.contents = contents.replace(
        /dependencies\s*\{/,
        `dependencies {\n${MEDIA_DEP}`
      );
    }
    return mod;
  });

  config = withMainApplication(config, (mod) => {
    const contents = mod.modResults.contents;
    if (contents.includes("PaperclipTtsPackage()")) {
      return mod;
    }

    const packageMarker = "// add(MyReactNativePackage())";
    if (contents.includes(packageMarker)) {
      mod.modResults.contents = contents.replace(
        packageMarker,
        `${packageMarker}\n          add(PaperclipTtsPackage())`
      );
      return mod;
    }

    mod.modResults.contents = contents.replace(
      /(PackageList\(this\)\.packages\.apply\s*\{[\s\S]*?)(\n\s*\})/,
      `$1\n          add(PaperclipTtsPackage())$2`
    );
    return mod;
  });

  config = withDangerousMod(config, [
    "android",
    (mod) => {
      const androidPackage =
        mod.android?.package ?? "com.arkp.paperclip";
      const targetDir = path.join(
        mod.modRequest.platformProjectRoot,
        "app",
        "src",
        "main",
        "java",
        ...androidPackage.split(".")
      );
      fs.mkdirSync(targetDir, { recursive: true });

      const sourceDir = path.join(__dirname, "android", "tts");
      for (const fileName of TTS_FILES) {
        let source = fs.readFileSync(path.join(sourceDir, fileName), "utf8");
        if (androidPackage !== "com.arkp.paperclip") {
          source = source.replace(
            /^package com\.arkp\.paperclip\b/m,
            `package ${androidPackage}`
          );
        }
        fs.writeFileSync(path.join(targetDir, fileName), source, "utf8");
      }
      return mod;
    },
  ]);

  return config;
}

module.exports = withPaperclipTts;
