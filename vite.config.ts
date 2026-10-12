import vinext from 'vinext';
import {defineConfig} from 'vite';

// Local Node server: secrets are loaded by the dev/start scripts, server-side only.
export default defineConfig({
  plugins: [vinext()],
  server: {host: '127.0.0.1', port: 5173, strictPort: true},
});
