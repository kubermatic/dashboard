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
import type {ReactNode} from 'react';
import {Navigate, Outlet, useParams, type RouteObject} from 'react-router';
import {isAuthenticated} from '@/api/session';
import {adminRoutes} from '@/features/admin/routes';
import {CLUSTER_PAGES} from '@/features/clusters/routes';
import {toRoutes, type PageLoader} from '@/lib/lazy-page';
import {FrontPage} from '@/pages/front-page';
import {ErrorPage, NotFoundPage} from '@/pages/messages';
import {ProjectIndex} from '@/pages/project-index';
import {Shell} from '@/shell/shell';

const PROJECT_PAGES: Record<string, PageLoader> = {
  overview: async () => ({Component: (await import('@/features/overview/page')).OverviewPage}),
  sshkeys: async () => ({Component: (await import('@/features/ssh-keys/page')).SshKeysPage}),
  members: async () => ({Component: (await import('@/features/members/page')).MembersPage}),
  serviceaccounts: async () => ({Component: (await import('@/features/service-accounts/page')).ServiceAccountsPage}),
  clustertemplates: async () => ({
    Component: (await import('@/features/cluster-templates/page')).ClusterTemplatesPage,
  }),
  backups: async () => ({Component: (await import('@/features/backups/backups')).BackupsPage}),
  'backups/:backupID': async () => ({Component: (await import('@/features/backups/backup-details')).BackupDetailsPage}),
  snapshots: async () => ({Component: (await import('@/features/backups/snapshots')).SnapshotsPage}),
  'snapshots/:backupID': async () => ({
    Component: (await import('@/features/backups/snapshot-details')).SnapshotDetailsPage,
  }),
  restores: async () => ({Component: (await import('@/features/backups/restores')).RestoresPage}),
};

function RequireSession(): ReactNode {
  return isAuthenticated() ? <Outlet /> : <Navigate to="/" replace />;
}

function OldSnapshotAddress(): ReactNode {
  const {projectID, backupID} = useParams();
  return <Navigate to={`/projects/${projectID}/snapshots/${backupID}`} replace />;
}

export const routes: RouteObject[] = [
  {path: '/', Component: FrontPage},
  ...toRoutes({
    '/terms-of-service': async () => ({Component: (await import('@/pages/terms-of-service')).TermsOfServicePage}),
  }),
  {
    Component: RequireSession,
    // Stays empty for the moment in which a page is loaded on demand.
    HydrateFallback: () => null,
    children: [
      {
        Component: Shell,
        children: [
          {
            // Inside the shell, so that the navigation stays usable.
            ErrorBoundary: ErrorPage,
            children: [
              ...toRoutes({
                projects: async () => ({Component: (await import('@/features/projects/page')).ProjectsPage}),
                account: async () => ({Component: (await import('@/features/account/page')).AccountPage}),
                'rest-api': async () => ({Component: (await import('@/pages/api-docs')).ApiDocsPage}),
              }),
              {
                path: 'projects/:projectID',
                children: [
                  {index: true, Component: ProjectIndex},
                  // The address in the classic UI.
                  {path: 'backups/snapshots/:backupID', Component: OldSnapshotAddress},
                  ...toRoutes({...PROJECT_PAGES, ...CLUSTER_PAGES, ...edition.projectPages}),
                ],
              },
              adminRoutes,
              {path: '*', Component: NotFoundPage},
            ],
          },
        ],
      },
    ],
  },
];
