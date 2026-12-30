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

import {type NavItem, type NavSection} from '@kubermatic/ui-kit';
import {
  ArchiveRestore,
  ArrowLeft,
  KeyRound,
  LayoutDashboard,
  LayoutTemplate,
  Server,
  ShieldCheck,
} from '@kubermatic/ui-kit/icons';
import {edition} from '@edition';
import {Link, useLocation} from 'react-router';
import {useAdminSettings} from '@/data/settings';
import {useFeatureGates, useProject} from '@/data/projects';
import {linkIcon, linksIn} from '@/lib/custom-links';
import {usePermission} from '@/lib/permissions';

// Pages that belong to a list but have their own address.
const RELATED: Record<string, string> = {
  wizard: 'clusters',
  'external-cluster-wizard': 'externalclusters',
  'kubeone-wizard': 'kubeoneclusters',
};

const EXTERNAL_LISTS = ['externalclusters', 'kubeoneclusters'];

/** A group of pages that can be folded. */
export const group = (label: string): NavItem => ({
  label,
  id: `km-side-nav-field-${label.replace(' ', '-')}`,
  collapsible: true,
});

/** The sidebar entries of a project. */
export function useProjectNavigation(projectId: string): NavSection[] {
  const {pathname} = useLocation();
  const can = usePermission(projectId);
  const settings = useAdminSettings();
  const {data: featureGates} = useFeatureGates();
  const {data: project} = useProject(projectId);
  const [, , , segment = '', id = ''] = pathname.split('/');
  // Pages of external and KubeOne clusters are at "clusters/externalclusters/…".
  const current = RELATED[segment] ?? (EXTERNAL_LISTS.includes(id) ? id : segment);

  const page = (view: string, label: string, id = view): NavItem => {
    const allowed = can(view, 'view');
    const inactive = project && project.status !== 'Active';
    return {
      label,
      isActive: current === view,
      disabled: !allowed,
      disabledReason: `Cannot enter this view. ${
        inactive ? 'Selected project is not active.' : 'Missing required rights.'
      }`,
      render: <Link id={`km-nav-item-${id}`} to={`/projects/${projectId}/${view}`} />,
    };
  };
  const external = !!settings.enableExternalClusterImport;

  return [
    {
      items: [
        {...page('overview', 'Project Overview'), icon: <LayoutDashboard />},
        {
          ...group('Resources'),
          defaultOpen: true,
          icon: <Server />,
          items: [
            page('clusters', 'Clusters'),
            ...(external
              ? [
                  page('externalclusters', 'External Clusters', 'external-clusters'),
                  page('kubeoneclusters', 'KubeOne Clusters', 'kubeone-clusters'),
                ]
              : []),
          ],
        },
        {...page('clustertemplates', 'Cluster Templates', 'cluster-templates'), icon: <LayoutTemplate />},
        ...(settings.enableEtcdBackup
          ? [
              {
                ...group('Backups'),
                icon: <ArchiveRestore />,
                items: [
                  page('backups', 'Automatic Backups'),
                  page('snapshots', 'Snapshots'),
                  page('restores', 'Restores'),
                ],
              },
            ]
          : []),
        ...(edition.isEnterprise && settings.enableClusterBackups
          ? [
              {
                ...group('Cluster Backups'),
                icon: <ArchiveRestore />,
                items: [
                  page('clusterbackups', 'Backups'),
                  page('clusterschedules', 'Schedules'),
                  page('clusterrestores', 'Restores'),
                  page('backupstoragelocations', 'Storage Locations'),
                ],
              },
            ]
          : []),
        ...(edition.isEnterprise
          ? [{...page('kyvernopolicies', 'Kyverno Policies', 'kyverno-policies'), icon: <ShieldCheck />}]
          : []),
        {
          ...group('Access'),
          icon: <KeyRound />,
          items: [
            ...(featureGates?.disableUserSSHKey ? [] : [page('sshkeys', 'SSH Keys')]),
            page('members', 'Members'),
            ...(edition.isEnterprise ? [page('groups', 'Groups')] : []),
            page('serviceaccounts', 'Service Accounts', 'service-accounts'),
          ],
        },
      ],
    },
  ];
}

/** The links that administrators add to the sidebar. */
export function useCustomNavigation(): NavSection[] {
  const links = linksIn(useAdminSettings().customLinks, 'default');
  return links.length === 0
    ? []
    : [
        {
          items: links.map(link => ({
            label: link.label ?? '',
            icon: <img src={linkIcon(link)} alt="" className="size-4 dark:invert" />,
            render: <a href={link.url} target="_blank" rel="noopener noreferrer" />,
          })),
        },
      ];
}

export const BACK_TO_PROJECTS: NavSection[] = [
  {
    items: [
      {label: 'Back to projects', icon: <ArrowLeft />, render: <Link id="km-nav-item-projects" to="/projects" />},
    ],
  },
];
