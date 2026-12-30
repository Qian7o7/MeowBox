# Third-Party Open-Source Licenses

MeowBox itself is licensed under **GPL-3.0**. The direct open-source packages used to build MeowBox are listed below:

| Package | License | Purpose |
| --- | --- | --- |
| [electron](https://github.com/electron/electron) | MIT | Desktop application runtime |
| [react](https://github.com/facebook/react) | MIT | UI rendering library |
| [react-dom](https://github.com/facebook/react) | MIT | React DOM bindings |
| [zustand](https://github.com/pmndrs/zustand) | MIT | Lightweight state management |
| [tailwindcss](https://github.com/tailwindlabs/tailwindcss) | MIT | Utility-first CSS framework |
| [@tailwindcss/vite](https://github.com/tailwindlabs/tailwindcss) | MIT | Vite integration for Tailwind CSS |
| [lucide-react](https://github.com/lucide-icons/lucide) | ISC | UI icons |
| [vite](https://github.com/vitejs/vite) | MIT | Frontend bundler & dev server |
| [esbuild](https://github.com/evanw/esbuild) | MIT | Electron main/preload bundler |
| [typescript](https://github.com/microsoft/TypeScript) | Apache-2.0 | Static type checking |
| [electron-builder](https://github.com/electron-userland/electron-builder) | MIT | Windows installer & portable packaging |

## Optional External Tool

- **FFmpeg** is **NOT** bundled with MeowBox. If the user has FFmpeg installed locally (for example via WinGet or PATH), MeowBox invokes it optionally to generate video thumbnails and playable previews for codecs not natively decoded by Electron (such as H.264 `.mp4` or `.mov`).
