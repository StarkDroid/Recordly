# Code signing

Nothing has been purchased. This document covers what can be done for free and
what cannot.

## Windows

### SignPath Foundation

Free code signing for open-source projects.

- Intended for OSS projects with a public repository and a build that can run in
  CI.
- Requires an application and review; approval is not instant.
- Signing happens through SignPath's service, usually from GitHub Actions.
- Good fit if Recordly keeps an OSI-approved license and publishes reproducible
  release builds.

### Certum Open Source Code Signing

Free open-source certificate from Certum.

- Requires project documentation, a public repository and identity verification.
- The certificate is issued to the project or developer, not to an anonymous
  build.
- Works with `signtool` and CI signing.
- Availability and exact terms change; confirm before planning a release date.

### What free certificates do not solve

- SmartScreen reputation is per certificate and per download history. A new
  certificate starts without reputation.
- EV certificates can shorten reputation building, but they are paid.
- Signing proves the binary came from the certificate holder; it does not make
  Windows trust the app immediately.

### Recommended sequence

1. Ship unsigned GitHub releases with SHA-256 checksums and a clear install
   note.
2. Apply to SignPath Foundation and Certum Open Source in parallel.
3. Sign the installer and the main executable once a certificate exists.
4. Add signature verification to the release workflow and document the
   fingerprint.
5. Only buy an EV certificate if SmartScreen warnings become a measured
   adoption problem.

## macOS

There is no free notarization path.

- Developer ID signing and notarization require the Apple Developer Program
  (99 USD/year).
- Ad-hoc signing is free (`codesign --sign -`), but Gatekeeper still warns and
  the app is not notarized.
- Users can bypass the warning with right-click → Open or System Settings →
  Privacy & Security, but that is not a good default.
- Homebrew Cask can distribute an unsigned build with a caveat, but the warning
  remains.

macOS is not part of the Windows-first release. Notarization stays deferred until
the Apple Developer Program is purchased.

## Linux

- Linux distributions do not require code signing for normal downloads.
- AppImage can carry a detached GPG signature.
- Flatpak and Snap stores handle signing and sandbox metadata.
- Linux is deferred until Windows and macOS parity.

## Release checks

Every release should publish:

- Installer and portable archive.
- SHA-256 checksums.
- Signing certificate fingerprint when signed.
- Link to the privacy policy and the source commit.
- Minimum Windows version and WebView2 requirement.

## Current decision

Do not buy a certificate yet. Build the release pipeline so signing is a single
step, apply for the free OSS options, and ship unsigned builds with checksums
until a certificate is issued.
