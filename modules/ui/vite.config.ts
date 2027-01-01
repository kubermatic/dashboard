// Copyright 2026 The Kubermatic Kubernetes Platform contributors.
//
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//     http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import {createReadStream, existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import type {Plugin} from 'vite';
import {defineConfig} from 'vitest/config';

const path = (relative: string): string => fileURLToPath(new URL(relative, import.meta.url));
const edition = process.env.KUBERMATIC_EDITION === 'ce' ? 'ce' : 'ee';
const api = process.env.KKP_API ?? 'http://127.0.0.1:8080';

// In the image both UIs share /assets and /config. This serves them during development.
function classicAssets(): Plugin {
  return {
    name: 'classic-assets',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = (req.url ?? '').split('?')[0]!.replace(/^\/config\//, '/assets/config/');
        const file = path(`../web/src${decodeURIComponent(url)}`);
        const allowed = url === '/favicon.png' || url.startsWith('/assets/');
        if (!allowed || !file.startsWith(path('../web/src/')) || !existsSync(file)) {
          return next();
        }
        if (file.endsWith('.svg')) {
          res.setHeader('Content-Type', 'image/svg+xml');
        }
        createReadStream(file).pipe(res);
      });
    },
  };
}

// Only the import alias keeps the editions apart, so a mistake must break the build.
function noEnterpriseCode(): Plugin {
  return {
    name: 'no-enterprise-code',
    apply: 'build',
    buildEnd() {
      const found = [...this.getModuleIds()].filter(id => id.startsWith(path('./src/ee/')));
      if (edition === 'ce' && found.length > 0) {
        this.error(`The Community Edition must not contain ${found.join(', ')}`);
      }
    },
  };
}

export default defineConfig(({command}) => ({
  // The Go server delivers the built files from /ui/. Page URLs do not contain this prefix.
  base: command === 'build' ? '/ui/' : '/',
  plugins: [react(), tailwindcss(), classicAssets(), noEnterpriseCode()],
  resolve: {alias: {'@edition': path(`./src/${edition}/index.ts`), '@': path('./src')}},
  server: {
    port: 8000,
    // The API only accepts WebSocket connections whose origin matches its own host.
    proxy: {'/api': {target: api, changeOrigin: true, headers: {Origin: new URL(api).origin}, ws: true}},
  },
  test: {
    environment: 'jsdom',
    environmentOptions: {jsdom: {url: 'https://kkp.example.com/'}},
    setupFiles: ['./src/test/setup.ts'],
    restoreMocks: true,
    // Every test opens the real application, which takes a while on a busy machine.
    testTimeout: 20_000,
    maxWorkers: '50%',
  },
}));
