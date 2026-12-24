import { defineConfig } from 'vite';

// GitHub Pages serves the game from a folder, so every link has to be relative.
export default defineConfig({ base: './' });
