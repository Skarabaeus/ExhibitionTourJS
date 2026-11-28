import { defineConfig } from 'vite';

/**
 * Library build.
 *   npm run build:lib         → dist/index.js, dist/element.js (three is a peer dependency)
 *   npm run build:standalone  → dist/exhibition-tour.standalone.js (three bundled, for a plain <script type="module">)
 */
export default defineConfig(({ mode }) => {
  const standalone = mode === 'standalone';
  return {
    publicDir: false,
    build: {
      outDir: 'dist',
      emptyOutDir: false,
      sourcemap: true,
      minify: standalone ? 'oxc' : false,
      target: 'es2022',
      lib: standalone
        ? { entry: { 'exhibition-tour.standalone': 'src/element.ts' }, formats: ['es'] }
        : { entry: { index: 'src/index.ts', element: 'src/element.ts' }, formats: ['es'] },
      rolldownOptions: {
        external: standalone ? [] : [/^three($|\/)/],
      },
    },
  };
});
