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

import {edition} from '@edition';
import {Navigate, type RouteObject} from 'react-router';
import {toRoutes, type PageLoader} from '@/lib/lazy-page';
import {NotFoundPage} from '@/pages/messages';
import {AdminLayout} from './layout';

const PAGES: Record<string, PageLoader> = {
  defaults: async () => ({Component: (await import('./defaults/page')).DefaultsPage}),
  limits: async () => ({Component: (await import('./limits/page')).LimitsPage}),
  customization: async () => ({Component: (await import('./customization/page')).CustomizationPage}),
  announcements: async () => ({Component: (await import('./announcements/page')).AnnouncementsPage}),
  accounts: async () => ({Component: (await import('./accounts/page')).AccountsPage}),
  administrators: async () => ({Component: (await import('./administrators/page')).AdministratorsPage}),
  globalviewers: async () => ({Component: (await import('./global-viewers/page')).GlobalViewersPage}),
  applications: async () => ({Component: (await import('./applications/page')).ApplicationsPage}),
  datacenters: async () => ({Component: (await import('./datacenters/page')).DatacentersPage}),
  presets: async () => ({Component: (await import('./presets/page')).PresetsPage}),
  seeds: async () => ({Component: (await import('./seeds/page')).SeedsPage}),
  'seeds/:seedName': async () => ({Component: (await import('./seeds/details')).SeedPage}),
  opa: async () => ({Component: (await import('./opa/page')).OpaPage}),
  rulegroups: async () => ({Component: (await import('./rule-groups/page')).RuleGroupsPage}),
  backupdestinations: async () => ({Component: (await import('./backup-destinations/page')).BackupDestinationsPage}),
};

export const adminRoutes: RouteObject = {
  path: 'settings',
  Component: AdminLayout,
  children: [
    {index: true, element: <Navigate to="defaults" replace />},
    ...toRoutes({...PAGES, ...edition.adminPages}),
    {path: '*', Component: NotFoundPage},
  ],
};
