import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import solid from 'vite-plugin-solid';

// The Supabase URL and publishable key keep the names the Next.js app used
// (NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY): like Next.js, Vite compiles
// variables with this prefix into the bundle at build time. Nothing else is exposed.
export default defineConfig({
  envPrefix: 'NEXT_PUBLIC_',
  // .env files are read from the repository root, where .env.example is (as with the Next.js app).
  envDir: fileURLToPath(new URL('..', import.meta.url)),
  plugins: [solid()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // Carbon nests selectors inside @position-try rules, which lightningcss's minifier rejects; it
  // keeps going and drops only those rules (they place the date picker, which the console does not use).
  css: { lightningcss: { errorRecovery: true } },
  build: { target: 'es2022', chunkSizeWarningLimit: 2048 },
});
