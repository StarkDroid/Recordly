import { svelte } from "@sveltejs/vite-plugin-svelte";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

export default defineConfig({
	plugins: [tailwindcss(), svelte()],
	clearScreen: false,
	server: {
		port: 1420,
		strictPort: true,
		host: "127.0.0.1",
		watch: {
			ignored: ["**/src-tauri/**"],
		},
	},
	build: {
		target: "esnext",
		minify: true,
		sourcemap: false,
	},
	// The legacy app keeps a PostCSS config at the repo root. The rewrite uses
	// @tailwindcss/vite directly, so keep PostCSS from walking up to it.
	css: {
		postcss: {
			plugins: [],
		},
	},
});
