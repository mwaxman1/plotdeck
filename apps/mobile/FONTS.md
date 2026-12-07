# Bundled fonts

Both families are bundled offline in the app binary (no download, no system-default-only
typography) and loaded with `expo-font` at startup:

| Role | Family | Weights used | Source package | License |
| --- | --- | --- | --- | --- |
| Labels and prose | Inter | 400, 600 | `@expo-google-fonts/inter` 0.4.2 | SIL Open Font License 1.1 |
| Measured values | JetBrains Mono | 400, 500 | `@expo-google-fonts/jetbrains-mono` 0.4.1 | SIL Open Font License 1.1 |

License texts are committed at `assets/fonts-licenses/`; the full upstream packages (which
include the license files) are pinned in the root lockfile.
