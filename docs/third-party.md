# Third-party code and assets

Everything in this repository was written during the Kiroween 2026 Submission Period (the first commit is 26 November 2026). Nothing pre-existing was brought in.

## Runtime dependencies
| Package | Version | Licence | Used for |
|---|---|---|---|
| `ws` | 8.x | MIT | WebSocket server and the crowd simulator |
| `qrcode` | 1.5.x | MIT | The QR code on the screen pages |

Their own dependencies (30 production packages in total) are all MIT or ISC licensed; see `package-lock.json`.

## Development dependency
| Package | Version | Licence | Used for |
|---|---|---|---|
| `fast-check` | 3.x | MIT | Property-based tests (not shipped to browsers) |

## Not used
- No images, logos, fonts or audio files. Art is drawn in code (SVG and CSS). Sound is generated in the browser with Web Audio.
- Text uses the system's own fonts (`Georgia` and the platform sans-serif), loaded from the device, not from the network.
- No third-party scripts, analytics, CDNs or network requests from the pages.
- The test browser (Google Chrome) is used only to run the headless tests and is not part of the project.
- No third-party trademarks appear in the product. The board game's trademark is not used anywhere in the apps; the apps say "spirit board".

## Kiro
The project was built with Kiro. Specs, steering and hooks are in `.kiro/`, and the PossessionKit power is in `power/`.
