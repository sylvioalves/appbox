# Changelog

All notable changes to Appbox are recorded in this file. The format
follows Keep a Changelog and the version numbers follow semantic
versioning. The version in package.json, the pkgver in the PKGBUILD
and the newest entry below always agree, which scripts/check.sh
verifies.

## [Unreleased]

## [1.3.0] - 2026-11-30

### Added

- Download status. A sidebar button shows the overall progress and
  the number of running downloads. Its panel lists the recent
  downloads with their progress, speed and time left, or the reason
  they failed or were blocked, and opens a saved file or its folder.
  The status bar shows the current download, and a desktop
  notification tells when one ends or is blocked.

### Fixed

- A download left interrupted by the network no longer holds one of
  the app's download slots forever. It is cancelled after 30 seconds.
- Attachments served from another host than the app's own, such as
  Gmail attachments, download again. The redirect to that host is
  still never loaded as a page, but a response that is a file is
  saved.

## [1.2.0] - 2026-11-20

### Added

- A Debian package for amd64 and arm64 built by packaging/deb with
  the Electron release of the Flatpak bundled, attached to every
  GitHub release by the release workflow, which can also be started
  by hand for an existing tag.
- A Markets app with a watchlist of stocks, funds, indices,
  currencies and crypto from Yahoo Finance: sparklines, a 1D to 5Y
  chart with hover and drag to measure, and prices in their own
  currency or converted to BRL, USD or EUR.

### Fixed

- Apps fill the whole window when Appbox starts maximized on
  Wayland. The views now follow the size of the window content
  instead of the window events, which arrive before the new size.

## [1.1.0] - 2026-11-07

### Added

- A Flatpak manifest under packaging/flatpak that bundles Electron
  and runs it through zypak, with the launcher the sandbox needs.
- Inside the sandbox the login autostart entry goes through the
  Background portal, over a small D-Bus client of its own, and the
  setting is kept in the app state.

## [1.0.0] - 2026-11-07

First public release.

### Added

- One window for web apps, each in its own isolated session, with a
  sidebar to switch between them and a catalog of ready-made entries
  for common services plus a custom entry for any address.
- A GitHub tracker that lists the pull requests waiting on you and
  runs saved searches against the repositories you follow.
- Profile export and import, with the sessions included only in an
  archive encrypted with a passphrase.
- A user-level install script, an Arch Linux PKGBUILD and an
  AppStream metainfo file under the id io.github.sylvioalves.appbox.

[Unreleased]: https://github.com/sylvioalves/appbox/compare/v1.3.0...HEAD
[1.3.0]: https://github.com/sylvioalves/appbox/releases/tag/v1.3.0
[1.2.0]: https://github.com/sylvioalves/appbox/releases/tag/v1.2.0
[1.1.0]: https://github.com/sylvioalves/appbox/releases/tag/v1.1.0
[1.0.0]: https://github.com/sylvioalves/appbox/releases/tag/v1.0.0
