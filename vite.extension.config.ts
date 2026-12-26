import { defineConfig, type Plugin } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import fs from "node:fs"
import path from "node:path"
import { zipSync } from "fflate"

const root = path.resolve(__dirname, "extension")
const outDir = path.resolve(__dirname, "dist/extension")

/**
 * Chrome extension build: `pnpm build:extension` → dist/extension (Load unpacked)
 * and dist/camzu-extension.zip. The editor page reuses the web app's source.
 */
export default defineConfig({
  root,
  base: "/",
  publicDir: path.resolve(root, "public"),
  // Read VITE_GOOGLE_CLIENT_ID etc. from the project-root .env files.
  envDir: __dirname,
  plugins: [react(), tailwindcss(), zipExtension()],
  resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
  build: {
    outDir,
    emptyOutDir: true,
    target: "chrome116",
    modulePreload: false,
    rollupOptions: {
      input: {
        editor: path.resolve(root, "editor.html"),
        popup: path.resolve(root, "popup.html"),
        offscreen: path.resolve(root, "offscreen.html"),
        setup: path.resolve(root, "setup.html"),
        screens: path.resolve(root, "screens.html"),
        background: path.resolve(root, "background.ts"),
        content: path.resolve(root, "content.ts"),
      },
      output: {
        entryFileNames: (chunk) =>
          chunk.name === "background" || chunk.name === "content"
            ? "[name].js"
            : "assets/[name]-[hash].js",
      },
    },
  },
})

function zipExtension(): Plugin {
  return {
    name: "camzu-extension-zip",
    apply: "build",
    closeBundle() {
      const files: Record<string, Uint8Array> = {}
      const walk = (dir: string) => {
        for (const f of fs.readdirSync(dir)) {
          const p = path.join(dir, f)
          if (fs.statSync(p).isDirectory()) walk(p)
          else
            files[path.relative(outDir, p).split(path.sep).join("/")] =
              fs.readFileSync(p)
        }
      }
      walk(outDir)
      const zipPath = path.resolve(__dirname, "dist/camzu-extension.zip")
      fs.writeFileSync(zipPath, zipSync(files, { level: 9 }))
      console.log(
        `\n  Extension ready: dist/extension (Load unpacked) · ${path.relative(__dirname, zipPath)}`,
      )
    },
  }
}
