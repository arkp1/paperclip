# Paperclip Privacy Policy

**Last updated:** 2026-12-25  
**App:** Paperclip  
**Application ID:** `com.arkp.paperclip`

Paperclip is an Android-first, local-first library for links: save links from other apps or by hand, see visual preview cards, organize them into folders, search locally, read saved articles in a distraction-free reader, and protect private folders behind device authentication. This policy explains what data the app accesses, how it is used, and your choices.

**In short: Paperclip does not collect your data.** The app has no analytics, no tracking, no ads, no accounts, and no backend server. Every feature and permission exists solely to serve you on your device; nothing is automatically sent to or stored by the developer. Data leaves your device only when you use a feature that talks to a service you choose — for example, when you save a link, Paperclip fetches that page's title and preview image directly from the website itself. Those requests go straight from your device to that website and are governed by its own privacy policy.

## Data the app accesses

Paperclip only handles data you explicitly choose to save or open:

- **Bookmarks:** title, URL, domain, description, notes, folder assignment, favourite status, creation/update timestamps, and reading progress. Stored locally on your device.
- **Folders:** names, colours, sort order, and which bookmarks belong to them. Stored locally on your device.
- **Preview images:** thumbnail images downloaded for saved links, stored in app-managed local storage.
- **Reader data:** cached article text for offline reading, reading position, and highlights/annotations. Stored locally on your device.
- **Private vault content:** private folders, private bookmarks, private reader data, and private preview images stored in a separate SQLCipher-encrypted vault, gated behind biometrics or your device PIN. Stored locally on your device.
- **Clipboard (optional):** when you paste a link in the save flow, Paperclip reads the clipboard to pre-fill the URL. Nothing is stored from the clipboard beyond the link you choose to save.
- **Share-intent payloads (optional):** when you share a link to Paperclip from another app, the shared URL is read transiently to create a bookmark. It is not stored beyond the bookmark you create.
- **Preferences:** theme, accent, font size, reader settings, and layout choices stored locally.

## How we use data

- Provide saved links, preview cards, folders, and search results.
- Show cached articles in the reader and track reading position.
- Protect private folders and their contents behind device authentication.
- Maintain your preferences (theme, fonts, layout, sort order).
- Generate preview metadata (title, description, images) from the URLs you save.
- Read article text aloud using text-to-speech when you choose **Listen to article**.

## Data sharing and transfers

- We do not sell data, run ads, or use third-party analytics. No backend operated by the developer receives your data.
- When you save a link, Paperclip fetches that page's metadata (title, description, preview image) directly from the website. That request goes from your device to that website and is governed by its privacy policy.
- **Exception for X (`x.com` / `twitter.com`) status links:** because X blocks direct unauthenticated metadata requests, entering or saving an X status URL sends the handle and status ID to `api.fxtwitter.com` (with fallback to `api.vxtwitter.com`) to fetch preview metadata (author, text, media). Those third-party services are governed by their own privacy policies.
- When you open an article in Reader, Paperclip fetches and parses the article page directly from its source.
- When you open a saved link externally, the URL is handed to your system browser, which handles it under its own policy.
- Paperclip never sends your bookmarks, notes, reading progress, preview images, or vault content to any server, including the developer's.

## Storage and retention

- Preferences, bookmarks, folders, reader data, and caches are stored locally on your device.
- Private folder records, private bookmarks, private reader data, and private preview images are stored in a separate SQLCipher-encrypted vault (`paperclip-private.db`). The vault encryption key is stored in Expo SecureStore, backed by Android Keystore.
- Clearing the app's data or uninstalling removes locally stored preferences, bookmarks, folders, reader data, preview images, and vault content.
- Some preferences (such as theme) may be included in Android's device backup if you have backup enabled; private vault data is not exported by the public backup feature.

## Permissions

| Permission | Required or optional | Why it is used |
|---|---|---|
| Device storage | Required | Read and write the local SQLite database, preview images, and vault files |
| Biometrics / device PIN | Optional (needed for private vault) | Unlock the private SQLCipher vault and private folders |
| Android Sharesheet (share intent) | Optional | Receive links you share from other apps into Paperclip |
| Clipboard | Optional | Paste assistance when saving a link |
| Text-to-speech | Optional | Read article text aloud in the reader |
| Browser linking | Optional | Open saved links in your system browser |

You can decline or revoke any optional permission in Android settings at any time. Without storage access, Paperclip cannot save bookmarks or previews. Without biometrics, you cannot use the private vault. Without clipboard, you must type or share links manually.

Paperclip does **not** request location, camera, contacts, microphone, or phone access.

## Security

- Local processing by default; all data stays on your device.
- Private data is stored in a SQLCipher-encrypted vault at rest.
- The vault key is held in Expo SecureStore (Android Keystore-backed) and is released only through the app's biometric/device-PIN flow.
- No backend operated by the developer stores your data.

## Your choices

- Turn off or decline biometrics if you do not want to use the private vault.
- Decline clipboard access if you prefer to type or share links manually.
- Do not save links you do not want stored locally.
- Clear cached preview images or clear app data to remove local content; uninstall removes all locally stored data.
- Review website privacy policies before saving links whose metadata Paperclip fetches.

## Children

Paperclip is not directed at children under 13 and should not be used by them.

## Changes

We may update this policy. Material changes will be reflected by updating the "Last updated" date above.

## Contact

Questions? Open an issue on the [Paperclip GitHub repository](https://github.com/arkp1/paperclip).
