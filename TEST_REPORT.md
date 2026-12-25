# Paperclip QA Test Report

App: `com.arkp.paperclip` 1.0.0 (versionCode 1, release APK `android/app/build/outputs/apk/release/app-release.apk`, built 2026-12-13)
Target: Emulator `Medium_Phone_API_37.0` (Android 16 / API 37, 1080x2400). Physical CPH2573 was left untouched; fingerprint simulation required the emulator.
Preconditions: device PIN `1234` set via `locksettings set-pin`; fingerprint id `1` enrolled via Settings + `adb emu finger touch 1`.
Artifacts: UI XML dumps, logs and backup fixtures in `.test-logs/` (`backup-tests/`).

> Batch 1 complete; Batch 2 in progress (Tests 5–6 done; Tests 7–8 pending). Batch 3 not started.
> Note: the emulator disappeared (adb daemon restarted, `adb devices` empty) right after the final test step, so the last library-count sanity dump was not captured. All results below are from dumps/logs captured before that; core assertions were already recorded. Emulator was re-established (used PIN `1234` to unlock user storage) for Batch 2.

## Batch 1 Summary

| # | Test | Status | Key Finding |
|---|------|--------|-------------|
| 1 | Vault logic | **FAIL** (partial) | Create/auth/PIN/fingerprint/folder-delete/restart persistence pass. **Warm background→foreground leaves the private folder list visible without re-auth; tapping a folder shows "This folder may have been deleted."** (F1) |
| 2 | Backup import/export | **PASS** | Export, fresh-install import, duplicate IDs (existing & in-file), case-insensitive folder-name conflict, bad version/format/records/corrupt JSON, bad URL, selection from Download all behaved correctly. Minor UX findings F4/F5. |
| 3 | Share target & deep links | **FAIL** | Deep links pass warm+cold. Cold `ACTION_SEND` of a URL saves. **Warm `ACTION_SEND` (foreground or backgrounded process) is silently ignored (F2); cold share of non-URL text gives no error feedback (F3).** |
| 4 | Clipboard chip | **PASS** | Chip appears when clipboard has text, tap pastes copied URL, duplicate hint replaces chip. |

## Batch 2 Summary

| # | Test | Status | Key Finding |
|---|------|--------|-------------|
| 5 | Reader offline | **PASS** | Saved BBC article rendered cached text + 2 distinct cached images in airplane mode after force-stop, across 5 scroll screens; no error/retry UI or JS errors. F8 noted for generic-UA 403s. |
| 6 | Stock launcher widgets | **PASS** | Small/medium/large added, refreshed 11→12 on save, medium+large resized 4→3 cols (small not resizable by design), all persisted resized across reboot, removed cleanly. No native rendering defects; benign widget-removal AppWidgetManager log only. |

---

## Test 1 — Vault logic

Environment setup: fresh release install, cleared data. Private space uses `expo-local-authentication` device-credential/biometric gate (`src/core/security/privateSpaceSession.ts`).

| Step | Result | Evidence |
|------|--------|----------|
| Create private folder (toggle "Private folder", name `VaultTest`) | PASS | BiometricPrompt "Unlock private folders" shown; PIN `1234` → folder created; Folders shows "Private. 1 folder.", snackbar "Folder created" |
| View private folder immediately after unlock | PASS | Private list shows `VaultTest. 0 saved.` |
| Cold-start lock gate | PASS | After force-stop + relaunch: Folders shows "Private. Locked."; tapping Private opens BiometricPrompt (PIN pad when no fingerprint enrolled, "Touch the fingerprint sensor" once enrolled) |
| Wrong PIN `0000` | PASS | Prompt stays open (`mCurrentFocus=Window{… BiometricPrompt}`), no unlock; system prompt shows no text error in uiautomator dump |
| Fingerprint (simulated) — unenrolled finger id 2 | PASS | `adb emu finger touch 2` while prompt shows "Touch the fingerprint sensor" → prompt stays (`BiometricPrompt`), no unlock |
| Fingerprint — enrolled finger id 1 | PASS | `adb emu finger touch 1` → prompt closes, app resumes, Private list shows `PublicQA` |
| Cancel flow | PASS (code-reviewed + observed) | `user_cancel` is mapped to silent "Unlock cancelled." and `navigateBack`; not separately re-run |
| Screen capture protection | PASS | With private space unlocked/screen protected, `screencap` returns a black frame and window flags include `SECURE`; flag clears again after navigating back to Folders / backgrounding |
| Move bookmark INTO vault | PASS (via folder conversion) | Moved `example.com` bookmark to public folder `PublicQA` (Uncategorized 0 saved, PublicQA 1 saved). Folder menu → "Make private" → fingerprint prompt → unlock → PublicQA moved into vault: All bookmarks 0 saved, Private. 2 folders; Private list shows `PublicQA. 1 saved.` |
| Move bookmark OUT of vault | PASS | Inside vault folder `PublicQA` → bookmark "More actions" → "Move to folder" → Uncategorized → folder becomes "No links here yet"; Folders shows All bookmarks 1 saved, Uncategorized 1 saved. Public bookmark picker never lists private folders (F6). |
| Delete private folder | PASS | Private list → `VaultTest` menu → Delete folder → confirm `Delete "VaultTest"? This folder is empty…` → list shows only `PublicQA`; no JS errors in logcat |
| Restart & verify state | PASS | Force-stop + relaunch: All bookmarks 1 saved, Uncategorized 1 saved, Private. Locked; cold tap Private + fingerprint → `PublicQA. 0 saved.` persisted; `VaultTest` stayed deleted |
| **Warm background → foreground lock** | **FAIL** | See F1 below (reproduced twice) |

### F1 (Bug) — Lock on background leaves stale private folder list and misleading folder error

Repro:
1. Unlock private space (fingerprint or PIN) and stay on the Private folder list (`VaultTest`, `PublicQA` visible).
2. Press Home (or launch Settings), wait ~2 s, bring Paperclip back (`am start -n com.arkp.paperclip/.MainActivity`).
3. Observe: Private list is still rendered with folder names/counts and **no auth prompt**.
4. Tap a folder.

Expected: private UI is dismissed/locked on leaving the app, and tapping Private prompts for biometric/PIN again (direct DB reads are indeed locked).
Actual: cached list remains visible; tapping a folder shows generic error `Something went wrong — This folder may have been deleted.` instead of unlocking or prompting. Going back and re-entering Private from the Folders tab does prompt correctly. Folder names/counts (not bookmark contents) remain visible after lock.

UI dump excerpt (step 3, after Home → resume):
```
Private | Create private folder | PublicQA. 0 saved. | PublicQA | 0 saved | More actions for PublicQA
```
UI dump excerpt (step 4, after tapping PublicQA):
```
Folder | Something went wrong | This folder may have been deleted.
```
Relevant code: `PrivateFoldersScreen.tsx` (`authorized` local state + `navigateBack` effect on `!isPrivateSpaceUnlocked()`), `privateSpaceSession.ts` `AppState` listener/lock path.

---

## Test 2 — Backup import/export

Backup format (`src/features/backup/services/backupService.ts`): `{format:"paperclip-backup", version:1, exportedAt, scope:"public", folders[], bookmarks[], images[]}`.

| Scenario | Result | Evidence |
|----------|--------|----------|
| Export JSON | PASS | Settings → Import & export → Export backup → SAF picker. Root & Download roots rejected by DocumentsUI ("Can't use this folder"); created `Download/PaperclipBackups`, granted access. Status: `Exported 1 links and 0 folders.` File `paperclip-backup-2026-12-21T22-51-44.json` (555 B) valid JSON; private folder excluded as documented. Filename timestamp is UTC (local date was Dec 22) — cosmetic. |
| Import into fresh install | PASS | `pm clear` → relaunch → Import backup → Downloads/PaperclipImport/`01-valid.json` → dialog `1 links, 0 folders, and 0 preview images will be merged.` → Import → `Imported 1 links, 0 folders, and 0 preview images.` |
| Duplicate IDs — re-import same file | PASS | `02-valid-dupe-again.json` (identical id + URL) → dialog offered merge → `Imported 0 links, 0 folders, and 0 preview images.` |
| Duplicate IDs — twice in one file | PASS | `10-dupe-in-file.json` (2 bookmarks, same id `bm-dupe-file`) → dialog `2 links…` → `Imported 1 links, 0 folders, and 0 preview images.` (first wins; see F5 on dialog count) |
| Folder-name conflict (case-insensitive) | PASS | `03-conflict-a.json` (folder `ConflictFolder` + bookmark A) → `Imported 1 links, 1 folders…`; `04-conflict-b.json` (folder `conflictfolder` id different + bookmark B pointing to it) → `Imported 1 links, 0 folders…`; library: ConflictFolder 1 saved, Uncategorized 2 saved, All bookmarks 3 saved → B fell back to Uncategorized |
| Invalid version | PASS | `05-bad-version.json` (version 2) → status `This backup version is not supported.`; library unchanged |
| Corrupt / truncated JSON | PASS (minor UX, F4) | `06-corrupt.json` → status `JSON Parse error: Unexpected end of input`; no crash, library unchanged |
| Invalid record | PASS | `07-invalid-record.json` (bookmarks contains a string) → `This backup contains invalid records.` |
| Non-object JSON | PASS | `09-non-object.json` (`"just a string"`) → `This file is not a Paperclip backup.` |
| Invalid bookmark URL inside valid doc | PASS | `08-bad-url.json` (`ftp://…`) → dialog `1 links…` → `Imported 0 links, 0 folders, and 0 preview images.` |
| Import files from Downloads | PASS | All fixtures placed in `/sdcard/Download/PaperclipImport` and selected via DocumentsUI (Downloads → PaperclipImport); picker correctly reopens at last folder and resets scroll to top |
| Library unchanged after rejected imports | PASS | Folders after all invalid imports: All bookmarks 3 saved, Uncategorized 2 saved, ConflictFolder 1 saved; no app crash in crash buffer |

### F4 (Minor UX) — Raw parser error shown for corrupt backup
Actual status: `JSON Parse error: Unexpected end of input`. Expected a user-facing message (e.g., "This file is not a valid backup."). No data changed, no crash.

### F5 (Minor UX) — Confirmation counts raw records, not importable ones
`10-dupe-in-file.json` dialog said `2 links, 0 folders, and 0 preview images will be merged.` but result was `Imported 1 links…` (in-file duplicate ID skipped during apply). Also duplicates already present still show as "will be merged" before the `Imported 0 links` result.

---

## Test 3 — Share target & deep links

| Scenario | Result | Evidence |
|----------|--------|----------|
| `ACTION_SEND` `text/plain` URL — cold start | PASS | `am force-stop` then `am start -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT 'https://example.net/shared-cold' -n com.arkp.paperclip/.MainActivity` → app launches to Home, All bookmarks increases 3→4, Uncategorized 2→3, new `example.net` card under Recently saved. Share dialog ("Saving link"/"Saved") not captured in dumps (auto-dismisses ~1 s after save). |
| `ACTION_SEND` `text/plain` URL — warm, app in foreground | **FAIL (F2)** | `Warning: Activity not started, intent has been delivered to currently running top-most instance.` No dialog, no bookmark (`shared-warm`, `shared-warm2` never saved; counts unchanged). No JS error logged. |
| `ACTION_SEND` `text/plain` URL — warm, app backgrounded (Home key) | **FAIL (F2)** | `Warning: Activity not started, its current task has been brought to the front`; no dialog, no bookmark (`shared-bg` not saved; All bookmarks stayed 4 saved / Uncategorized 3 saved). |
| `ACTION_SEND` `text/plain` without URL — cold start | **FAIL (F3)** | Text `just some text without a link` → app launches to Home; no "Could not save / This share did not contain a valid link." dialog at ~2 s or ~6 s; unchanged library |
| Deep link `paperclip://bookmarks/save?sharedUrl=…` — warm | PASS | Save sheet opens with URL prefilled (no placeholder), preview header `example.net`, `Preview unavailable — you can still save the link` |
| Deep link `paperclip://bookmarks/save?sharedUrl=…` — cold | PASS | Same result after force-stop |
| Deep link `paperclip://bookmarks/<id>` — warm | PASS | Opens "Saved link" detail for `42f52662-…` (example.com) with Open / Copy link |
| Deep link `paperclip://bookmarks/<id>` — cold | PASS | Same detail screen after force-stop |
| Deep link unknown id `paperclip://bookmarks/does-not-exist` | PASS | Graceful `Saved link — Something went wrong — This saved link may have been deleted.`; no crash |

### F2 (Bug) — Warm `ACTION_SEND` share intents are dropped
Repro: with app already running (foreground or backgrounded), send URL via `adb shell am start -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT 'https://example.net/shared-bg' -n com.arkp.paperclip/.MainActivity`.
Expected: `ShareIntentRouter` shows "Saving link" → "Saved to Paperclip." and creates the bookmark (as on cold start).
Actual: Android delivers to the running singleTask instance, but nothing happens — no dialog, no bookmark, no retry queue, no error log. Cold start with the identical intent works. Likely `onNewIntent`/`expo-share-intent` wiring issue (check `ShareIntentProvider` / native module config).

### F3 (Bug/Minor) — Non-URL shared text gives no feedback
Expected per `ShareIntentRouter.tsx`: dialog `Could not save` / `This share did not contain a valid link.`
Actual: cold share of plain text shows only Home; no dialog. (May be filtered natively by `expo-share-intent` before `hasShareIntent` is set.)

---

## Test 4 — Clipboard chip

| Step | Result | Evidence |
|------|--------|----------|
| Set clipboard to a URL | PASS | Opened saved-link detail (`paperclip://bookmarks/42f52662-…`), tapped "Copy link" (copies `https://example.com/qa-article`) |
| Open Save Link after returning to app | PASS | Home → "Save a link" FAB → sheet shows `Paste link from clipboard` chip |
| Tap chip | PASS | URL field populated; preview header `example.com`; `Preview unavailable — you can still save the link`; chip replaced by duplicate hint `Already saved as "example.com".` |
| Focus/AppState refresh | PASS | Chip state refreshed via `useFocusEffect` + `AppState` listener; chip absent/replaced once URL matches existing bookmark |

Observed side effect from automation, **not an app bug**: while navigating, stray taps hit the "Already in Paperclip" dialog's `Save another copy` action, creating 3 extra copies of `example.com` (All bookmarks 4 → 7). The `10-dupe-in-file.json` import then added 1 (→ 8 saved, Uncategorized 7, ConflictFolder 1), matching expectations. Automation was adjusted to dismiss dialogs before navigating.

---

## Test 5 — Reader offline

Environment note: emulator re-launched (`Medium_Phone_API_37.0`); app state from Batch 1 restored (`Uncategorized` 8 saved before this test). Emulator HTTPS egress works (host and Chrome loaded `https://example.com`). Earlier F7 was content/UA-specific, see F8.

| Step | Result | Evidence |
|------|--------|----------|
| Save article with images | PASS | `paperclip://bookmarks/save?sharedUrl=https%3A%2F%2Fwww.bbc.com%2Fnews%2Farticles%2Fc9vg2rj3erdmo` → preview `Preview found · title and description saved` (BBC headline + description) → `Save to Paperclip` → `Uncategorized` 9→10, card shows BBC headline + `bbc.com`. Waited 15 s for background article/image cache warm-up. |
| Online reader baseline | PASS | Opened card: reader shows headline, `bbc.com · 7 min read · 0%`, body text, image with alt/caption `Getty Images Masked individuals stand around a fire burning in a street at night-time`; no logcat warnings. |
| Enable airplane mode | PASS | `adb shell cmd connectivity airplane-mode enable`; `airplane_mode_on=1`; `dumpsys connectivity`: `Active default network: none`. |
| Force-stop + reopen offline | PASS | `am force-stop com.arkp.paperclip` → `am start -n com.arkp.paperclip/.MainActivity`; Home renders offline with saved BBC article as `Current article` in the `Worth a look` carousel. Only `ReactNativeJS: Running "main"` logged. |
| Open article offline | PASS | Tapped carousel article → reader shows cached headline, body text, and first cached image/caption immediately; no `Something went wrong` / `Try again` state. |
| Scroll through article offline | PASS | 5 swipe-up dumps (`.test-logs/t5_offline_scroll1..5.xml`): body text advanced through multiple paragraphs; second distinct cached image (`Supplied An unidentified woman stands with her back facing the camera...`) rendered at scroll 3–4; no error/retry UI; no `ReactNativeJS` or `AndroidRuntime:E` errors in logcat. |

Evidence dumps: `.test-logs/t5_save3.xml`, `t5_reader_bbc_online.xml`, `t5_offline_home.xml`, `t5_offline_reader1.xml`, `t5_offline_scroll1..5.xml`. Image rendering is asserted by presence of image nodes with real alt/caption while offline (with network disabled the remote source is unreachable; `ReaderScreen` `ArticleImageBlock` hides an image on load error, so visible nodes confirm the cached `localSrc` file rendered). No screenshot was needed.

### F8 (Minor compatibility) — Article fetch fails for sites that reject generic HTTP clients (HTTP 403)

Repro:
1. `paperclip://bookmarks/save?sharedUrl=https%3A%2F%2Fen.wikipedia.org%2Fwiki%2FPaperclip` (also `https://www.w3schools.com/html/html_images.asp`) → save → open saved link.
2. Observe reader: `Something went wrong — This article could not be prepared. Open the original or try refreshing the link.`
3. Logcat: `Could not load the article. Error: The article could not be downloaded.` (same for both URLs).
4. Host check: these URLs return HTTP 200 with a browser/`Expo` UA but HTTP 403 with an empty or `okhttp` UA (Wikipedia and W3Schools). BBC News returns 200 to all tested UAs and loads in the reader, so the failure is target-site UA filtering rather than a general fetch/network fault. Preview for W3Schools also showed `Preview unavailable` (no metadata / fetch rejected).

Expected: article extraction should work on common article sites by sending a browser-like `User-Agent` (and fallback preview metadata); Actual: 403 surfaces as the generic "article could not be prepared" error. Not fixed (test-only pass), recorded for triage.

---

## Test 6 — Stock launcher widgets

Environment note: the previous emulator snapshot was unresponsive to input/accessibility (host/emulator state, not an app issue), so the same AVD (`Medium_Phone_API_37.0`) was cold-booted (`-no-snapshot-load`). Device unlocked with PIN `1234` after reboot. Launcher: stock `com.google.android.apps.nexuslauncher` (API 37, 1080x2400). Widget providers at `/android/app/src/main/res/xml/widgetprovider_paperclip*.xml`.

| Step | Result | Evidence |
|------|--------|----------|
| Add small (2x2) | PASS | Widget picker → search `Paperclip` → Preview drag to home: `PaperclipSmall` bound as id=8, bounds `[305,384][776,936]` (471x552 px). Renders `11` / `saved links` + `+ Paste link` button. |
| Add medium (4x2) | PASS | `PaperclipMedium` id=9, bounds `[50,966][1030,1518]` (980x552 px). Header `Recent links` / `11 saved`, 3 visible list rows (scrollable). |
| Add large (4x4) | PASS | Added on second home page: `PaperclipLarge` id=7, bounds `[50,384][1030,1518]` (980x1134 px). Header `Recent links` / `11 saved`, ~6 visible rows with thumbnails/letter tiles, scrollable. |
| Trigger update | PASS | Saved `https://example.org/widget-refresh-test` via warm deep link (`paperclip://bookmarks/save?sharedUrl=...`) → all three widgets updated to `12 saved`; medium/large lists moved `example.org` to the top. Verified after returning Home (`updated_p1.png`, `updated_p2.png`). |
| Resize — small | PASS (not resizable by design) | Long-press shows only `Remove` bubble and no resize handles; provider `resizeMode=0` (`android:resizeMode="none"`). |
| Resize — medium | PASS | Dragged right resize handle 1030→760 px: width 980→726 px (4→3 cols), bounds `[50,966][776,1518]`; titles ellipsize cleanly, no overlap/clipping (`med_resized.png`). |
| Resize — large | PASS | Dragged right resize handle 1030→760 px on page 2: width 980→726 px (4→3 cols), bounds `[50,384][776,1518]`; 2-line titles wrap/ellipsize cleanly, list reflows (`large_resized.png`). |
| Reboot persistence | PASS | `adb reboot` → PIN unlock: `dumpsys appwidget` still lists same IDs (`PaperclipSmall` 8, `PaperclipMedium` 9, `PaperclipLarge` 7). Page 1 small+medium show `12` and keep resized medium width 726 px (`after_reboot_p2.png`); page 2 large keeps resized width 726 px, updated `example.org` first, and Gmail placement (`rb_other.png`). |
| Remove all | PASS | Long-press each widget → `Remove`: launcher shows `Item removed`; final `dumpsys appwidget` has no `com.arkp.paperclip` providers bound (only launcher search widget id=11) (`final_home.png`). |

Native widget rendering/layout notes:
- No rendering defects found at default or resized widths: rounded cards, counts, typography, thumbnails/letter tiles, chevrons and list rows rendered correctly in light theme (dark theme not triggered; launcher stayed light).
- Medium widget description says "Your three most recent saved links", but code renders a scrollable `ListWidget` (`slice(0,8)`) with 3 rows visible; large is scrollable across all bookmarks. Cosmetic copy/implementation mismatch, not a functional failure.
- Widget picker previews show only the placeholder Paperclip logo (no preview layout configured); expected Android fallback.
- On medium widget removal the app process logged twice: `AppWidgetManager: App widget provider info is null. PackageName=com.arkp.paperclip appWidgetId-9`. Benign cleanup log; no crash, ANR, or UI error.

Evidence: `.test-logs/test6-widgets.log`, `appwidget.log`, `t6.ps1`; screenshots `home_small.png`, `home_all.png`, `updated_p1.png`, `updated_p2.png`, `large_selected.png`, `large_resized.png`, `small_sel.png`, `med_sel.png`, `med_resized.png`, `after_reboot_p2.png`, `rb_other.png`, `final_home.png`; dumps `home_all.xml`, `after_reboot_p1.xml`, `after_reboot_p2.xml`, `rb_other.xml`, `med_resized.xml`, `final_home.xml`.

---

## Other Observations / Notes

- **F6 (Design observation / gap vs plan wording):** Bookmark "Move to folder" pickers (`ReaderScreen.openMove` / `BookmarkActionsDialog.openMove`) call `getAllFolders()`, which filters `is_private = 0`. Private folders never appear as move targets, so a bookmark cannot be moved directly into the vault via "Move to folder". Vault entry is only via folder-level "Make private" (and exit via "Remove from private" or moving the bookmark to a public folder/Uncategorized from inside the vault, which works). `moveBookmark()` itself already supports vault folders.
- **F7 (Preview/reader fetch):** Link metadata preview reported `Preview unavailable — you can still save the link` for `https://example.com/...` and `https://example.net/...`, and the reader showed `Something went wrong — This article could not be prepared.` for the imported example.com link, even though the emulator can ping external hosts. Could be environment egress filtering or an app fetch issue; needs a real article URL + network verification before Batch 2 reader-offline test. **Resolved in Test 5:** emulator HTTPS egress works, BBC preview/metadata and article fetch succeed; earlier `/qa-article` example URL likely 404 and example.com has no OG tags. Remaining UA-403 compatibility issue is F8.
- Device-authentication prompt is a system `BiometricPrompt`; while it is up, `screencap` returns black due to the app's FLAG_SECURE (expected).
- `uiautomator dump` does not expose RN `EditText` values for the URL field; prefill was verified via preview domain/placeholder disappearance instead.
- Crash buffer scan showed no crashes from `com.arkp.paperclip` (only an unrelated `droid.bluetooth` native crash and a FeatureFlags config warning).
- Emulator disconnected/stopped right after the duplicate-in-file import verification; physical `CPH2573` also no longer listed by `adb devices`.

## Suggested Next Steps (not done — awaiting review)
1. Review F1/F2/F3 and decide whether to fix; triage F8 (browser-like User-Agent for article/preview fetches).
2. Batch 2 remaining: Tests 7 (gestures & navigation), 8 (dialogs/sheets/timers). Network egress verified in Test 5; BBC News URLs are reliably parseable by the reader.
