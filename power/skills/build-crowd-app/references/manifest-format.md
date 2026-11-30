# App manifest

Put it at `apps/<app-name>/manifest.json`. The MCP tool `validate_app_manifest` checks it.

```json
{
  "name": "tug-of-war",
  "title": "Tug of War",
  "summary": "Two halves of the room shake their phones to pull a rope.",
  "inputs": [
    { "kind": "shake", "touchAlternative": "tap-fast" },
    { "kind": "choice" }
  ],
  "phoneModes": ["shake", "choice", "wait"],
  "aggregation": { "perPhone": "latest", "order": "independent" },
  "broadcastsUiOnRoom": true,
  "showsPhoneText": false,
  "dependencies": []
}
```

## Rules
- `name`: kebab-case, 2 to 30 characters, starts with a letter. No trademarked board name anywhere in the manifest.
- `inputs`: at least one. `kind` must be one of `tilt`, `tap`, `shake`, `choice`, `ask`. A `tilt` or `shake` input needs a `touchAlternative` (for example `touch-pad` or `tap-fast`).
- `phoneModes`: modes from `tilt`, `choice`, `tap`, `shake`, `ask`, `wait`. Each input kind needs its mode (`tilt` needs `tilt`, and so on).
- `aggregation.perPhone` must be `latest`. `aggregation.order`, if present, must be `independent`.
- `broadcastsUiOnRoom` must be `true`.
- If the app shows text from phones (`showsPhoneText: true`, or an `ask` input), set `"rendersPhoneText": "textContent"`.
- `dependencies`: only `ws` and `qrcode` are allowed. Ask before adding another.
