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
  Button,
  ConfirmDialog,
  DescriptionItem,
  DescriptionList,
  StatusBadge,
  type StatusBadgeProps,
} from '@kubermatic/ui-kit';
import {edition} from '@edition';
import {useMutation, useQueryClient} from '@tanstack/react-query';
import {useState, type ReactNode} from 'react';
import {migrateClusterToExternalCcm, type Cluster, type ClusterHealth, type SeedSettings} from '@/api/generated';
import {clusterKey} from '@/data/clusters';
import {useAdminSettings} from '@/data/settings';
import {toTexts} from '@/lib/labels';
import {notify} from '@/lib/notify';
import {pluginName} from '../spec/security-fields';
import {ADMISSION_PLUGINS} from '../spec/values';
import {pluginsOf} from './admission-plugins';
import {Badges} from './summary';

export const OPA_DEPRECATED =
  'OPA (Open Policy Agent) has been deprecated in KKP 2.28 and will be removed in a future release. ' +
  'Kyverno has replaced it as an Enterprise Edition feature for policy management.';

const HEALTH: Record<string, {tone: StatusBadgeProps['tone']; text: string}> = {
  HealthStatusUp: {tone: 'success', text: 'Running'},
  HealthStatusDown: {tone: 'error', text: 'Failed'},
  HealthStatusProvisioning: {tone: 'pending', text: 'Provisioning'},
};

interface InformationProps {
  projectId: string;
  cluster: Cluster;
  health?: ClusterHealth;
  seedSettings?: SeedSettings;
  running: boolean;
  canEdit: boolean;
}

/** What users need less often. Open while the cluster does not run, because it shows which part is missing. */
export function Information(props: InformationProps): ReactNode {
  const {projectId, cluster, health, seedSettings, running, canEdit} = props;
  const hidden = useAdminSettings().annotations?.hiddenAnnotations ?? [];
  const {spec = {}, status, labels, annotations} = cluster;
  const {clusterNetwork: network, mla, kubelb, auditLogging} = spec;
  const mlaEnabled = mla?.loggingEnabled || mla?.monitoringEnabled;
  const shownAnnotations = Object.fromEntries(
    Object.entries(annotations ?? {}).filter(([key]) => !hidden.includes(key)),
  );

  return (
    <details open={!running} className="rounded-lg border bg-card">
      <summary className="cursor-pointer px-6 py-4 font-display text-base font-bold text-heading">
        Additional Cluster Information
      </summary>
      <div className="grid gap-x-10 gap-y-8 px-6 pb-6 lg:grid-cols-2">
        <Group title="Control Plane">
          <Health label="API Server" state={health?.apiserver} />
          <Health label="etcd" state={health?.etcd} />
          <Health label="Scheduler" state={health?.scheduler} />
          <Health label="Controller" state={health?.controller} />
          {!spec.cloud?.edge && <Health label="Machine Controller" state={health?.machineController} />}
          <Health label="Operating System Manager" state={health?.operatingSystemManager} />
          <Health label="User Controller Manager" state={health?.userClusterControllerManager} />
          {spec.kubernetesDashboard?.enabled && (
            <Health label="Kubernetes Dashboard" state={health?.kubernetesDashboard} />
          )}
          {edition.isEnterprise && kubelb?.enabled && <Health label="Kubermatic KubeLB" state={health?.kubelb} />}
          {edition.isEnterprise && spec.kyverno?.enabled && <Health label="Kyverno" state={health?.kyverno} />}
        </Group>
        <Group title="Networking">
          <Text label="Proxy Mode">{network?.proxyMode}</Text>
          <Text label="Expose Strategy">{spec.exposeStrategy}</Text>
          <List label="Allowed IP Ranges for API server" values={spec.apiServerAllowedIPRanges?.cidrBlocks} />
          {/* The second block of a dual-stack cluster is for IPv6. */}
          <Text label="Pods CIDR">{network?.pods?.cidrBlocks?.join(', ')}</Text>
          <Text label="Services CIDR">{network?.services?.cidrBlocks?.join(', ')}</Text>
          <Text label="Node CIDR Mask Size">
            {[network?.nodeCidrMaskSizeIPv4, network?.nodeCidrMaskSizeIPv6].filter(Boolean).join(', ')}
          </Text>
          <Flag label="Node Local DNS Cache" value={network?.nodeLocalDNSCacheEnabled} />
          <Flag label="Konnectivity" value={network?.konnectivityEnabled} />
        </Group>
        <Group title="OPA" note={spec.opaIntegration?.enabled && OPA_DEPRECATED}>
          {spec.opaIntegration?.enabled ? (
            <>
              <Health label="Gatekeeper Controller" state={health?.gatekeeperController} />
              <Health label="Gatekeeper Audit" state={health?.gatekeeperAudit} />
            </>
          ) : (
            <Flag label="Policy Control" value={false} />
          )}
        </Group>
        {seedSettings?.mla?.user_cluster_mla_enabled && (
          <Group title="Monitoring, Logging & Alerting">
            {mla?.monitoringEnabled ? (
              <Health label="Monitoring" state={health?.monitoring} />
            ) : (
              <Flag label="User Cluster Monitoring" value={false} />
            )}
            {mla?.loggingEnabled ? (
              <Health label="Logging" state={health?.logging} />
            ) : (
              <Flag label="User Cluster Logging" value={false} />
            )}
            {mlaEnabled && <Health label="Alertmanager Config" state={health?.alertmanagerConfig} />}
            {mlaEnabled && <Health label="Gateway" state={health?.mlaGateway} />}
          </Group>
        )}
        <Group title="Admission Plugins">
          {ADMISSION_PLUGINS.map(plugin => (
            <Flag key={plugin} label={pluginName(plugin)} value={pluginsOf(spec).includes(plugin)} />
          ))}
          <List
            label="Event Rate Limit Config"
            values={Object.entries(spec.eventRateLimitConfig ?? {}).map(
              ([type, {qps, burst, cacheSize}]) => `${type}: QPS ${qps}, Burst ${burst}, Cache Size ${cacheSize}`,
            )}
          />
          <List label="Pod Node Selector Config" values={toTexts(spec.podNodeSelectorAdmissionPluginConfig)} />
        </Group>
        <Group title="Other">
          <Flag
            label="Audit Logging"
            value={auditLogging?.enabled}
            detail={auditLogging?.enabled ? auditLogging.policyPreset || 'custom' : undefined}
          />
          {spec.cloud?.azure && <Flag label="Assign Availability Set" value={spec.cloud.azure.assignAvailabilitySet} />}
          <Flag label="User SSH Key Agent" value={spec.enableUserSSHKeyAgent} />
          {kubelb?.enabled && <Flag label="Kubermatic KubeLB" value />}
          {kubelb?.enabled && kubelb.useLoadBalancerClass && <Flag label="KubeLB: Use LoadBalancer Class" value />}
          {kubelb?.enabled && kubelb.enableGatewayAPI && <Flag label="KubeLB: Enable Gateway API" value />}
          <Flag
            label={spec.disableCsiDriver ? 'External CCM' : 'External CCM/CSI'}
            value={status?.externalCCMMigration === 'NotNeeded'}
          />
          {spec.disableCsiDriver && <Flag label="CSI Storage Driver" value={false} />}
          {status?.externalCCMMigration && (
            <CcmMigration
              projectId={projectId}
              cluster={cluster}
              state={status.externalCCMMigration}
              canEdit={canEdit}
            />
          )}
          <List label="Labels" values={toTexts(labels)} />
          <List label="Annotations" values={toTexts(shownAnnotations)} />
        </Group>
      </div>
    </details>
  );
}

function Group({title, note, children}: {title: string; note?: ReactNode; children: ReactNode}): ReactNode {
  return (
    <section>
      <h3 className="mb-3 text-sm font-bold text-heading">{title}</h3>
      {note && <p className="mb-3 text-xs text-muted-foreground">{note}</p>}
      <DescriptionList>{children}</DescriptionList>
    </section>
  );
}

function Health({label, state = ''}: {label: string; state?: string}): ReactNode {
  const {tone, text} = HEALTH[state] ?? {tone: 'neutral', text: 'Unknown'};
  return (
    <DescriptionItem term={label}>
      <StatusBadge tone={tone}>{text}</StatusBadge>
    </DescriptionItem>
  );
}

function Flag({label, value, detail}: {label: string; value?: boolean; detail?: string}): ReactNode {
  return (
    <DescriptionItem term={label}>
      {value ? 'Enabled' : 'Disabled'}
      {detail && ` (${detail})`}
    </DescriptionItem>
  );
}

const Text = ({label, children}: {label: string; children?: string}): ReactNode =>
  children && <DescriptionItem term={label}>{children}</DescriptionItem>;

const List = ({label, values}: {label: string; values?: string[]}): ReactNode =>
  !!values?.length && (
    <DescriptionItem term={label}>
      <Badges values={values} />
    </DescriptionItem>
  );

const MIGRATION: Record<string, {title: string; text: string}> = {
  NotNeeded: {title: 'Not Needed', text: 'External CCM is already in use.'},
  Supported: {title: 'Supported', text: 'External CCM is not used but supported.'},
  Unsupported: {title: 'Unsupported', text: 'External CCM is not used and not supported.'},
  InProgress: {title: 'In Progress', text: 'Migration procedure to the external CCM is in progress.'},
};

/** The cloud controller manager (CCM) used to be a part of Kubernetes. Old clusters can move to the external one. */
function CcmMigration(props: {projectId: string; cluster: Cluster; state: string; canEdit: boolean}): ReactNode {
  const {projectId, cluster, state, canEdit} = props;
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const {title, text} = MIGRATION[state] ?? {title: state, text: ''};

  const start = useMutation({
    mutationFn: () =>
      migrateClusterToExternalCcm({
        path: {project_id: projectId, cluster_id: cluster.id!},
        // An empty object, as the old UI sends it.
        body: {} as unknown as undefined,
        throwOnError: true,
      }),
    onSuccess: () => {
      notify.success(`Started external CCM migration procedure of ${cluster.name} cluster`);
      void queryClient.invalidateQueries({queryKey: clusterKey(projectId, cluster.id)});
      setConfirming(false);
    },
  });

  return (
    <DescriptionItem term="External CCM/CSI Migration">
      {title}
      <p className="text-xs text-muted-foreground">{text}</p>
      {state === 'Supported' && canEdit && (
        <Button variant="outline" size="sm" className="mt-1" onClick={() => setConfirming(true)}>
          Start Migration
        </Button>
      )}
      <ConfirmDialog
        open={confirming}
        title="External CCM Migration"
        description={
          <>
            Start external CCM migration procedure of <b>{cluster.name}</b> cluster?
          </>
        }
        confirmLabel="Start"
        busy={start.isPending}
        onConfirm={() => start.mutate()}
        onOpenChange={setConfirming}
      />
    </DescriptionItem>
  );
}
