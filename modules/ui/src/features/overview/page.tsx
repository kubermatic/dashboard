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

import {Badge, Button, Meter, Page, PageContent, PageHeader, Section, StatusBadge} from '@kubermatic/ui-kit';
import {Pencil} from '@kubermatic/ui-kit/icons';
import {edition} from '@edition';
import {useState, type ReactNode} from 'react';
import {Link} from 'react-router';
import type {Cluster, ExternalCluster, User} from '@/api/generated';
import {POLL} from '@/api/query';
import {PageAction} from '@/components/action-button';
import {useMembers, useServiceAccounts, useSshKeys} from '@/data/access';
import {useBackups} from '@/data/backups';
import {useClusterTemplates} from '@/data/cluster-templates';
import {useClusters, useExternalClusters} from '@/data/clusters';
import {useFeatureGates, useProject, useProjectId} from '@/data/projects';
import {useAdminSettings} from '@/data/settings';
import {useProjectRefusal} from '@/features/projects/actions';
import {ProjectDialog} from '@/features/projects/dialogs';
import {getExternalProvider, getProvider, providerName} from '@/lib/clusters';
import {usePermission} from '@/lib/permissions';
import {ClusterTabs} from './cluster-tabs';
import {CreateMenu} from './create-menu';

export function OverviewPage(): ReactNode {
  const projectId = useProjectId();
  const {data: project} = useProject(projectId);
  const settings = useAdminSettings();
  const refusal = useProjectRefusal();
  const canSeeMembers = usePermission(projectId)('members', 'view');
  const [editing, setEditing] = useState(false);

  const clusters = useClusters(projectId);
  const external = useExternalClusters(projectId, !!settings.enableExternalClusterImport);
  const members = useMembers(projectId, canSeeMembers);
  const noEdit = project && refusal(project, 'edit');

  return (
    <Page>
      <PageHeader
        title={project?.name ?? 'Project Overview'}
        status={
          project && (
            <StatusBadge tone={project.status === 'Active' ? 'success' : 'warning'}>{project.status}</StatusBadge>
          )
        }
        description={project && `Project ID: ${projectId}`}
        actions={
          <>
            <PageAction
              label="Edit Project"
              icon={<Pencil />}
              secondary
              allowed={!!project && !noEdit}
              reason={noEdit}
              onClick={() => setEditing(true)}
            />
            <CreateMenu projectId={projectId} />
          </>
        }
      />
      <PageContent className="flex flex-col gap-6">
        <Labels labels={project?.labels} />
        <Counters
          projectId={projectId}
          clusters={clusters.data?.clusters?.length}
          external={external.data}
          canSeeMembers={canSeeMembers}
        />
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <ClusterTabs projectId={projectId} clusters={clusters} external={external} />
          <div className="flex min-w-0 flex-col gap-6">
            {edition.ProjectQuota && <edition.ProjectQuota projectId={projectId} />}
            <Distribution clusters={clusters.data?.clusters ?? []} external={external.data ?? []} />
            <Access
              projectId={projectId}
              owners={project?.owners ?? []}
              members={members.data ?? []}
              canSeeMembers={canSeeMembers}
            />
          </div>
        </div>
      </PageContent>
      {editing && project && <ProjectDialog project={project} onClose={() => setEditing(false)} />}
    </Page>
  );
}

function Labels({labels = {}}: {labels?: Record<string, string>}): ReactNode {
  const entries = Object.entries(labels);
  return (
    entries.length > 0 && (
      <ul aria-label="Labels" className="flex flex-wrap gap-2">
        {entries.map(([key, value]) => (
          <li key={key}>
            <Badge variant="secondary">{value ? `${key}: ${value}` : key}</Badge>
          </li>
        ))}
      </ul>
    )
  );
}

interface CountersProps {
  projectId: string;
  clusters?: number;
  external?: ExternalCluster[];
  canSeeMembers: boolean;
}

function Counters({projectId, clusters, external, canSeeMembers}: CountersProps): ReactNode {
  const settings = useAdminSettings();
  const {data: gates} = useFeatureGates();
  const hasSshKeys = !!gates && !gates.disableUserSSHKey;
  const sshKeys = useSshKeys(projectId, hasSshKeys);
  const accounts = useServiceAccounts(projectId, canSeeMembers);
  const templates = useClusterTemplates(projectId, POLL.overview);
  const backups = useBackups(projectId, {interval: POLL.overview, enabled: !!settings.enableEtcdBackup});
  const kubeOne = external?.filter(cluster => getExternalProvider(cluster) === 'kubeOne').length;

  const counters: [label: string, page: string, count: number | undefined, visible: boolean | undefined][] = [
    ['Clusters', 'clusters', clusters, true],
    [
      'External Clusters',
      'externalclusters',
      external && external.length - (kubeOne ?? 0),
      settings.enableExternalClusterImport,
    ],
    ['KubeOne Clusters', 'kubeoneclusters', kubeOne, settings.enableExternalClusterImport],
    ['Cluster Templates', 'clustertemplates', templates.data?.length, true],
    ['Backups', 'backups', backups.data?.length, settings.enableEtcdBackup],
    ['SSH Keys', 'sshkeys', sshKeys.data?.length, hasSshKeys],
    ['Service Accounts', 'serviceaccounts', accounts.data?.length, canSeeMembers],
  ];

  return (
    <ul aria-label="Resources" className="grid grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))] gap-3">
      {counters
        .filter(([, , , visible]) => visible)
        .map(([label, page, count]) => (
          <li key={page}>
            <Link
              to={`/projects/${projectId}/${page}`}
              className="flex h-full flex-col rounded-lg border bg-card px-4 py-3 text-card-foreground outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <span className="text-2xl font-semibold">{count ?? '–'}</span> <span className="text-sm">{label}</span>
            </Link>
          </li>
        ))}
    </ul>
  );
}

function Distribution({clusters, external}: {clusters: Cluster[]; external: ExternalCluster[]}): ReactNode {
  const names = [...clusters.map(getProvider), ...external.map(getExternalProvider)].map(providerName);
  const counts = new Map<string, number>();
  names.forEach(name => counts.set(name, (counts.get(name) ?? 0) + 1));

  return (
    <Section title="Cluster Distribution">
      {names.length === 0 ? (
        <p className="text-sm text-muted-foreground">No clusters available.</p>
      ) : (
        <div className="flex flex-col gap-4">
          {[...counts]
            .sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
            .map(([name, count]) => (
              <Meter
                key={name}
                label={name}
                value={count}
                max={names.length}
                valueText={`${count} of ${names.length}`}
              />
            ))}
        </div>
      )}
    </Section>
  );
}

interface AccessProps {
  projectId: string;
  owners: User[];
  members: User[];
  canSeeMembers: boolean;
}

function Access({projectId, owners, members, canSeeMembers}: AccessProps): ReactNode {
  const names = (users: User[]): string =>
    users
      .map(user => user.name || user.email)
      .sort()
      .join(', ') || '–';
  const others = members.filter(member => !owners.some(owner => owner.email === member.email));

  return (
    <Section
      title="Access"
      actions={
        canSeeMembers && (
          <Button
            variant="outline"
            size="sm"
            nativeButton={false}
            render={<Link to={`/projects/${projectId}/members`} />}
          >
            Show All Members
          </Button>
        )
      }
    >
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
        <dt className="text-muted-foreground">Owners</dt>
        <dd>{names(owners)}</dd>
        {canSeeMembers && (
          <>
            <dt className="text-muted-foreground">Members</dt>
            <dd>{names(others)}</dd>
            {edition.GroupNames && (
              <>
                <dt className="text-muted-foreground">Groups</dt>
                <dd>
                  <edition.GroupNames projectId={projectId} />
                </dd>
              </>
            )}
          </>
        )}
      </dl>
    </Section>
  );
}
