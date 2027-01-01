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

import {useEffect} from 'react';
import {useLocation, useParams} from 'react-router';
import {useAppConfig} from '@/config/config';
import {useProjects} from '@/data/projects';
import {useUserSettings} from '@/data/me';

const TITLES: Record<string, string> = {
  projects: 'Projects',
  account: 'User Settings',
  settings: 'Admin Panel',
  'rest-api': 'API Documentation',
  overview: 'Overview',
  clusters: 'Clusters',
  externalclusters: 'External Clusters',
  kubeoneclusters: 'KubeOne Clusters',
  clustertemplates: 'Cluster Templates',
  members: 'Members',
  groups: 'Groups',
  sshkeys: 'SSH Keys',
  serviceaccounts: 'Service Accounts',
  backups: 'Backups',
  snapshots: 'Snapshots',
  restores: 'Restores',
  clusterbackups: 'Cluster Backups',
  clusterschedules: 'Cluster Schedules',
  clusterrestores: 'Cluster Restores',
  backupstoragelocations: 'Backup Storage Locations',
  kyvernopolicies: 'Kyverno Policies',
  wizard: 'Create Cluster',
  'external-cluster-wizard': 'Add External Cluster',
  'kubeone-wizard': 'Import KubeOne Cluster',
};

/** Names the page in the browser tab, for example "Members in Project 'Shop'". */
export function usePageTitle(): void {
  const {pathname} = useLocation();
  const {projectID} = useParams();
  const {branding, postfix_page_title} = useAppConfig().config;
  const {displayAllProjectsForAdmin} = useUserSettings();
  const {data: projects} = useProjects(displayAllProjectsForAdmin);
  const project = projects?.find(({id}) => id === projectID)?.name;
  const segments = pathname.split('/').filter(Boolean);
  const view = TITLES[(projectID ? segments[2] : segments[0]) ?? ''] ?? '';
  const postfix = branding?.postfix_page_title || postfix_page_title;
  const page = project ? `${view} in Project '${project}'` : view;
  const title =
    [page, postfix].filter(Boolean).join(' | ') || branding?.product_name || 'Kubermatic Kubernetes Platform';

  useEffect(() => {
    document.title = title;
  }, [title]);
}
