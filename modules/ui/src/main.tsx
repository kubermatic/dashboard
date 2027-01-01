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

import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import {RouterProvider, createBrowserRouter} from 'react-router';
import {setupClient} from '@/api/client';
import type {GlobalSettings} from '@/api/generated';
import {createQueryClient} from '@/api/query';
import {initSession} from '@/api/session';
import {applyBranding} from '@/config/branding';
import {loadAppConfig} from '@/config/config';
import {ADMIN_SETTINGS} from '@/data/settings';
import {AppProviders} from './app';
import {routes} from './router';
import './styles.css';

async function start(): Promise<void> {
  setupClient();
  const [config] = await Promise.all([loadAppConfig(), initSession()]);
  config.config.branding = await applyBranding(config.config.branding);

  const queryClient = createQueryClient(
    () => !!queryClient.getQueryData<GlobalSettings>(ADMIN_SETTINGS)?.notifications?.hideErrors,
  );
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <AppProviders config={config} queryClient={queryClient}>
        <RouterProvider router={createBrowserRouter(routes)} />
      </AppProviders>
    </StrictMode>,
  );
}

void start();
