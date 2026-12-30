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

import {
  Badge,
  Button,
  CopyButton,
  DescriptionItem,
  DescriptionList,
  Meter,
  Section,
  StatusBadge,
  type StatusBadgeProps,
} from '@kubermatic/ui-kit';
import {useState, type ReactNode} from 'react';
import type {Cluster, ClusterHealth, MasterVersion} from '@/api/generated';
import {CniLogo, ProviderLogo} from '@/components/logos';
import {RelativeTime} from '@/components/relative-time';
import {useAppConfig} from '@/config/config';
import {useDatacenter} from '@/data/datacenters';
import {useFeatureGates} from '@/data/projects';
import {getProvider} from '@/lib/clusters';
import {compareVersions, endOfLife} from '@/lib/versions';
import {
  useClusterMetrics,
  useClusterSshKeys,
  useCniVersions,
  usePresetState,
  useUpgrades,
  type PresetState,
} from './data';
import {CniVersionDialog, ClusterVersionDialog} from './version-dialogs';

type Tone = StatusBadgeProps['tone'];

const PRESET_TONES: Record<PresetState, Tone> = {Active: 'success', Disabled: 'neutral', Deleted: 'error'};
const ENCRYPTION_TONES: Record<string, Tone> = {
  Active: 'success',
  Pending: 'pending',
  Failed: 'error',
  EncryptionNeeded: 'warning',
};

interface SummaryProps {
  projectId: string;
  cluster: Cluster;
  health?: ClusterHealth;
  running: boolean;
  canEdit: boolean;
}

/** The main properties of a cluster. */
export function Summary({projectId, cluster, health, running, canEdit}: SummaryProps): ReactNode {
  const {id = '', annotations, spec = {}, status} = cluster;
  const provider = getProvider(cluster);
  const datacenter = useDatacenter(spec.cloud?.dc)?.spec;
  const metrics = useClusterMetrics(projectId, id, running);
  const presetState = usePresetState(projectId, cluster);
  const proxy = spec.componentsOverride?.operatingSystemManager?.proxy;
  const encryption = status?.encryption?.phase;
  const {nodes, controlPlane} = metrics ?? {};

  return (
    <Section title="Properties">
      <div className="grid gap-x-10 lg:grid-cols-2">
        <DescriptionList className="content-start">
          <Versions projectId={projectId} cluster={cluster} health={health} canEdit={canEdit} />
          <DescriptionItem term="Cluster ID">
            <span className="flex items-center gap-1">
              {id}
              <CopyButton value={id} label="Copy cluster ID" />
            </span>
          </DescriptionItem>
          <DescriptionItem term="Created">
            <RelativeTime value={cluster.creationTimestamp} />
          </DescriptionItem>
          <DescriptionItem term="Provider">
            <ProviderLogo provider={provider} />
          </DescriptionItem>
          {provider !== 'bringyourown' && (
            <DescriptionItem term="Region">
              {datacenter ? `${datacenter.country} (${datacenter.location})` : '–'}
            </DescriptionItem>
          )}
          <DescriptionItem term="Seed">{datacenter?.seed ?? '–'}</DescriptionItem>
        </DescriptionList>
        <DescriptionList className="content-start max-lg:pt-3">
          <DescriptionItem term="Preset">
            <span className="flex flex-wrap items-center gap-2">
              {annotations?.presetName ?? '–'}
              {presetState && <StatusBadge tone={PRESET_TONES[presetState]}>{presetState}</StatusBadge>}
            </span>
          </DescriptionItem>
          {encryption && (
            <DescriptionItem term="Encryption at Rest">
              <StatusBadge tone={ENCRYPTION_TONES[encryption] ?? 'neutral'}>{encryption}</StatusBadge>
            </DescriptionItem>
          )}
          {spec.containerRuntime && <DescriptionItem term="Container Runtime">{spec.containerRuntime}</DescriptionItem>}
          {proxy?.httpProxy && <DescriptionItem term="HTTP(S) Proxy">{proxy.httpProxy}</DescriptionItem>}
          {proxy?.noProxy && (
            <DescriptionItem term="No Proxy">
              <Badges values={proxy.noProxy.split(',')} />
            </DescriptionItem>
          )}
          <SshKeys projectId={projectId} clusterId={id} />
          <Usage
            label="Nodes CPU Usage"
            unit="millicores"
            used={nodes?.cpuTotalMillicores}
            total={nodes?.cpuAvailableMillicores}
          />
          <Usage
            label="Nodes Memory Usage"
            unit="MiB"
            used={nodes?.memoryTotalBytes}
            total={nodes?.memoryAvailableBytes}
          />
          <Usage label="Control Plane CPU Usage" unit="millicores" used={controlPlane?.cpuTotalMillicores} />
          <Usage label="Control Plane Memory Usage" unit="MiB" used={controlPlane?.memoryTotalBytes} />
        </DescriptionList>
      </div>
    </Section>
  );
}

export function Badges({values}: {values: string[]}): ReactNode {
  return (
    <span className="flex flex-wrap gap-1">
      {values.map(value => (
        <Badge key={value} variant="secondary" className="max-w-full break-all whitespace-normal">
          {value}
        </Badge>
      ))}
    </span>
  );
}

function SshKeys({projectId, clusterId}: {projectId: string; clusterId: string}): ReactNode {
  const enabled = !useFeatureGates().data?.disableUserSSHKey;
  const {data} = useClusterSshKeys(projectId, clusterId, enabled);
  const names = data?.map(({name = ''}) => name).toSorted((a, b) => a.localeCompare(b));
  return (
    enabled && (
      <DescriptionItem term="SSH Keys">
        {names?.length ? <Badges values={names} /> : names ? 'No assigned keys' : '–'}
      </DescriptionItem>
    )
  );
}

// The names of the fields are misleading: "total" is what is in use, "available" is the limit, and "bytes" are MiB.
function Usage(props: {label: string; unit: string; used?: number; total?: number}): ReactNode {
  const {label, unit, used, total} = props;
  return (
    !!used && (
      <DescriptionItem term={label}>
        {total ? (
          <Meter
            aria-label={label}
            value={used}
            max={total}
            valueText={`${used} of ${total} ${unit}`}
            tone={used / total > 0.9 ? 'warning' : 'default'}
          />
        ) : (
          `${used} ${unit}`
        )}
      </DescriptionItem>
    )
  );
}

/** The versions that a cluster can change to, the newest first. */
export function versionChoices(current: string, upgrades: MasterVersion[]) {
  const others = upgrades.filter(({version = ''}) => version && compareVersions(version, current) !== 0);
  const isNewer = ({version = ''}: MasterVersion): boolean => compareVersions(version, current) > 0;
  const allowed = others.filter(({restrictedByKubeletVersion}) => !restrictedByKubeletVersion);
  return {
    versions: [...new Set(allowed.map(({version = ''}) => version))].toSorted((a, b) => compareVersions(b, a)),
    updatesAvailable: allowed.some(isNewer),
    // The nodes are too old for these.
    restricted: others.some(version => version.restrictedByKubeletVersion && isNewer(version)),
  };
}

function Versions(props: {projectId: string; cluster: Cluster; health?: ClusterHealth; canEdit: boolean}): ReactNode {
  const {projectId, cluster, health, canEdit} = props;
  const {id = '', spec = {}} = cluster;
  const [dialog, setDialog] = useState<'cluster' | 'cni'>();
  const {end_of_life: supportEnds} = useAppConfig().config;

  const apiRunning = !cluster.deletionTimestamp && health?.apiserver === 'HealthStatusUp';
  const machinesReady = getProvider(cluster) === 'edge' || health?.machineController === 'HealthStatusUp';
  const mayChange = canEdit && apiRunning && machinesReady;
  const hasCni = !!spec.cniPlugin && spec.cniPlugin.type !== 'none';

  // The generated type of a version is an object, but the API sends a string.
  const current = (spec.version as string | undefined) ?? '';
  const upgrades = useUpgrades(projectId, id, mayChange);
  const {versions, updatesAvailable, restricted} = versionChoices(current, mayChange ? upgrades : []);
  const support = endOfLife(current, supportEnds);

  const cni = spec.cniPlugin?.version ?? '';
  const cniVersions = useCniVersions(projectId, id, mayChange && hasCni)
    .filter(version => compareVersions(version, cni) > 0)
    .toSorted(compareVersions);

  const close = (): void => setDialog(undefined);

  return (
    <>
      <DescriptionItem term="Control Plane">
        <span className="flex flex-wrap items-center gap-2">
          v{current}
          {updatesAvailable && <StatusBadge tone="info">Updates available</StatusBadge>}
          {versions.length > 0 && (
            <Button variant="outline" size="sm" onClick={() => setDialog('cluster')}>
              Change Version
            </Button>
          )}
        </span>
        {support && (
          <p className={support.passed ? 'mt-1 text-xs text-destructive' : 'mt-1 text-xs text-muted-foreground'}>
            {support.text}
          </p>
        )}
        {restricted && (
          <p className="mt-1 text-xs text-muted-foreground">
            Some Kubernetes versions are not available due to incompatible nodes running in the cluster. Upgrade or
            recreate your nodes before you can upgrade your cluster to the latest version.
          </p>
        )}
      </DescriptionItem>
      {hasCni && (
        <DescriptionItem term="CNI Plugin">
          <span className="flex flex-wrap items-center gap-2">
            <CniLogo cni={spec.cniPlugin?.type} /> {cni}
            {mayChange && cniVersions.length > 0 && (
              <Button variant="outline" size="sm" onClick={() => setDialog('cni')}>
                Change CNI Version
              </Button>
            )}
          </span>
        </DescriptionItem>
      )}
      {dialog === 'cluster' && (
        <ClusterVersionDialog projectId={projectId} cluster={cluster} versions={versions} onClose={close} />
      )}
      {dialog === 'cni' && (
        <CniVersionDialog projectId={projectId} cluster={cluster} versions={cniVersions} onClose={close} />
      )}
    </>
  );
}
