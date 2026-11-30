# Paperclip Privacy Policy

**Effective date:** 2026-11-27  
**App:** Paperclip  
**Application ID:** `com.arkp.paperclip`

## Summary

Paperclip is an Android-first, local-first library for links. It saves links, organizes them into folders, lets you read saved articles offline, and protects private folders behind device authentication.

**There is no account, no backend, no cloud sync, no analytics, and no advertising.** All data stays on your device.

## What data Paperclip handles

Paperclip only handles data you explicitly choose to save or open:

- **Bookmarks:** title, URL, domain, description, notes, folder assignment, favourite status, creation/update timestamps, and reading progress.
- **Folders:** names, colours, sort order, and which bookmarks belong to them.
- **Preview images:** thumbnail images downloaded for saved links, stored in app-managed local storage.
- **Reader data:** cached article text for offline reading, reading position, and highlights/annotations.
- **Private vault content:** private folders, private bookmarks, private reader data, and private preview images stored in a separate SQLCipher-encrypted vault.

## Where data is stored

Everything is stored **locally on your device**:

- **SQLite database** (`paperclip.db`) — bookmarks, folders, settings, reading progress, and public preview metadata.
- **SQLCipher vault** (`paperclip-private.db`) — private folder records, private bookmarks, private article content, and private preview images. The vault is encrypted at rest.
- **Filesystem** — preview image files in app-managed storage.
- **Expo SecureStore** — the SQLCipher vault encryption key, backed by Android Keystore.

Paperclip does **not** upload your bookmarks, folders, notes, reading progress, preview images, or vault content to any server.

## What Paperclip does NOT collect

Paperclip does not collect, store, or transmit:

- Personal identity information (name, email, phone number, etc.)
- Location data
- Contacts
- Camera or microphone input
- Usage analytics or telemetry
- Crash reports to third-party services
- Advertising or tracking identifiers for ad targeting

## Network access

Paperclip makes network requests **only when you explicitly trigger them**:

- **Saving a link:** fetches metadata (title, description, images) from the URL you provide so a preview card can be generated.
- **Opening an article in Reader:** fetches and parses the article page for offline reading.
- **Opening a saved link externally:** hands the URL to your system browser.

No data is sent to Paperclip's developers, and there is no Paperclip server that receives your information.

## Permissions

Paperclip requests access to device capabilities only as needed for its features:

| Capability | Why it is used |
|---|---|
| Device storage | Read and write the local SQLite database, preview images, and vault files |
| Biometrics / device PIN | Unlock the private SQLCipher vault and private folders |
| Android Sharesheet (share intent) | Receive links you share from other apps into Paperclip |
| Clipboard | Paste assistance when saving a link |
| Text-to-speech | Read article text aloud in the reader |
| Browser linking | Open saved links in your system browser |

Paperclip does **not** request location, camera, contacts, or microphone access.

## Children

Paperclip is not directed at children under 13. It does not knowingly collect personal information from children.

## Changes to this policy

If Paperclip's data practices change in the future (for example, if optional cloud sync is added), this policy will be updated in the repository at [`PRIVACY_POLICY.md`](PRIVACY_POLICY.md) and reflected in the app.

## Contact

This is an open-source repository maintained by arkp1. Questions about this privacy policy can be raised as issues on the [Paperclip GitHub repository](https://github.com/arkp1/paperclip).
