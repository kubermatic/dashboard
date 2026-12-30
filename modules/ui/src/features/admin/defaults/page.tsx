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
  Field,
  MultiCombobox,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  ToggleGroup,
  ToggleGroupItem,
} from '@kubermatic/ui-kit';
import {edition} from '@edition';
import {useEffect, useRef, type ReactNode} from 'react';
import type {GlobalSettings} from '@/api/generated';
import {SystemName} from '@/components/logos';
import {useAppConfig} from '@/config/config';
import {useDatacenters} from '@/data/datacenters';
import {useFeatureGates} from '@/data/projects';
import type {usePatchAdminSettings} from '@/data/settings';
import {docsUrl} from '@/lib/docs';
import {SavedNumber, SavedText, Setting, SettingsPage, SettingsSection, Tags, Toggle} from '../settings-form';
import {EventRateLimit} from './event-rate-limit';
import {StaticLabels} from './static-labels';

const OIDC_DOCS = 'tutorials-howtos/oidc-provider-configuration/share-clusters-via-delegated-oidc-authentication/';
const OPA_DEPRECATED =
  'OPA (Open Policy Agent) has been deprecated in KKP 2.28 and will be removed in a future release. Kyverno has replaced it as an Enterprise Edition feature for policy management.';
const DASHBOARD_DEPRECATED =
  'Kubernetes Dashboard is no longer maintained. This feature is deprecated and may be removed in a future release.';
const OPERATING_SYSTEMS = [
  ['ubuntu', 'Ubuntu'],
  ['flatcar', 'Flatcar'],
  ['amzn2', 'Amazon Linux 2'],
  ['rhel', 'RHEL'],
  ['rockylinux', 'Rocky Linux'],
] as const;
const IP_ALLOCATION_MODES = ['POOL', 'DHCP'];
const CHECKSUM_ALGORITHMS = [
  {value: '', label: 'None'},
  ...['CRC32', 'CRC32C', 'SHA1', 'SHA256'].map(value => ({value, label: value})),
];

interface PartProps {
  settings: GlobalSettings;
  patch: ReturnType<typeof usePatchAdminSettings>['patch'];
}

export function DefaultsPage(): ReactNode {
  return (
    <SettingsPage title="Defaults">
      {(settings, patch) => (
        <>
          <SettingsSection title="New Clusters">
            <ClusterDefaults settings={settings} patch={patch} />
          </SettingsSection>
          <SettingsSection title="Features">
            <Features settings={settings} patch={patch} />
          </SettingsSection>
          <SettingsSection title="Machines, Labels and Limits">
            <Resources settings={settings} patch={patch} />
          </SettingsSection>
          <SettingsSection title="Provider Defaults">
            <ProviderDefaults settings={settings} patch={patch} />
          </SettingsSection>
        </>
      )}
    </SettingsPage>
  );
}

function ClusterDefaults({settings, patch}: PartProps): ReactNode {
  const {cleanupOptions, opaOptions, mlaOptions, machineDeploymentOptions} = settings;
  const enforceInfo = (name: string, where = 'cluster creation'): string =>
    `Set "${name}" checkbox on ${where} to enabled by default. Enable "Enforce" to make users unable to edit the checkbox.`;
  return (
    <>
      <Setting
        label="Cleanup on Cluster Deletion"
        info='Set "clean up connected load balancers" and "clean up connected volumes (PVs and PVCS)" checkboxes on Cluster Deletion to enabled by default. Enable "Enforce" to make users unable to edit the checkboxes.'
      >
        <Toggle
          id="km-cleanup-enable-setting"
          label="Enable by Default"
          checked={cleanupOptions?.enabled}
          onChange={enabled => patch({cleanupOptions: {enabled}})}
        />
        <Toggle
          id="km-cleanup-enforce-setting"
          label="Enforce Default"
          checked={cleanupOptions?.enforced}
          onChange={enforced => patch({cleanupOptions: {enforced}})}
        />
      </Setting>
      <Setting label="OPA Integration" info={enforceInfo('OPA Integration')} warning={OPA_DEPRECATED}>
        <Toggle
          id="km-opa-enable-setting"
          label="Enable by Default"
          checked={opaOptions?.enabled}
          onChange={enabled => patch({opaOptions: {enabled}})}
        />
        <Toggle
          id="km-opa-enforce-setting"
          label="Enforce Default"
          checked={opaOptions?.enforced}
          onChange={enforced => patch({opaOptions: {enforced}})}
        />
      </Setting>
      <Setting label="User Cluster Logging" info={enforceInfo('User Cluster Logging')}>
        <Toggle
          label="Enable by Default"
          checked={mlaOptions?.loggingEnabled}
          onChange={loggingEnabled => patch({mlaOptions: {loggingEnabled}})}
        />
        <Toggle
          label="Enforce Default"
          checked={mlaOptions?.loggingEnforced}
          onChange={loggingEnforced => patch({mlaOptions: {loggingEnforced}})}
        />
      </Setting>
      <Setting label="User Cluster Monitoring" info={enforceInfo('User Cluster Monitoring')}>
        <Toggle
          label="Enable by Default"
          checked={mlaOptions?.monitoringEnabled}
          onChange={monitoringEnabled => patch({mlaOptions: {monitoringEnabled}})}
        />
        <Toggle
          label="Enforce Default"
          checked={mlaOptions?.monitoringEnforced}
          onChange={monitoringEnforced => patch({mlaOptions: {monitoringEnforced}})}
        />
      </Setting>
      <Setting
        label="Auto Upgrades Machine Deployments"
        info={enforceInfo('Auto Upgrades Machine Deployments', 'machine deployments creation')}
      >
        <Toggle
          label="Enable by Default"
          checked={machineDeploymentOptions?.autoUpdatesEnabled}
          onChange={autoUpdatesEnabled => patch({machineDeploymentOptions: {autoUpdatesEnabled}})}
        />
        <Toggle
          label="Enforce Default"
          checked={machineDeploymentOptions?.autoUpdatesEnforced}
          onChange={autoUpdatesEnforced => patch({machineDeploymentOptions: {autoUpdatesEnforced}})}
        />
      </Setting>
    </>
  );
}

function Features({settings, patch}: PartProps): ReactNode {
  const {data: gates} = useFeatureGates();
  const {data: datacenters = []} = useDatacenters();
  // They count as enabled until they are known.
  const hasOidcKubeconfig = !gates || !!gates.oidcKubeCfgEndpoint;
  const hasDashboard = hasOidcKubeconfig && (!gates || !!gates.openIDAuthPlugin);
  const {enableDashboard, enableOIDCKubeconfig, enableShareCluster, disableAdminKubeconfig} = settings;
  const webTerminal = settings.webTerminalOptions?.enabled ?? settings.enableWebTerminal;

  // The API does not check the feature gates, so the dashboard is turned off here when it cannot work.
  const turnedOff = useRef(false);
  useEffect(() => {
    if (!hasDashboard && enableDashboard && !turnedOff.current) {
      turnedOff.current = true;
      patch({enableDashboard: false});
    }
  }, [hasDashboard, enableDashboard, patch]);

  return (
    <>
      <Setting
        label="Enable External Clusters"
        info="Enables external clusters in the UI and allows access to them through the API."
      >
        <Toggle
          id="km-enable-external-clusters-setting"
          label="Enable"
          checked={settings.enableExternalClusterImport}
          onChange={enableExternalClusterImport => patch({enableExternalClusterImport})}
        />
      </Setting>
      <Setting
        label="Enable Kubernetes Dashboard"
        info='Show/Hide "Open Dashboard" button on cluster details and allow/block Kubernetes Dashboard access through the API.'
        warning={DASHBOARD_DEPRECATED}
      >
        <Toggle
          id="km-enable-kubernetes-dashboard-setting"
          label="Enable"
          checked={enableDashboard}
          disabled={!hasDashboard}
          onChange={checked => patch({enableDashboard: checked})}
        />
        {!hasDashboard && (
          <Hint>This feature requires both OIDC Kubeconfig and OpenID Auth Plugin feature flags to be enabled.</Hint>
        )}
      </Setting>
      <Setting
        label="Enable OIDC Kubeconfig"
        info="Use OIDC provider as a proxy for kubeconfig download. When enabled, the option to download admin kubeconfig will be disabled from UI"
      >
        <Toggle
          id="km-enable-oidc-setting"
          label="Enable"
          checked={enableOIDCKubeconfig}
          disabled={!hasOidcKubeconfig}
          onChange={checked =>
            // The features that depend on it have to be turned on again on purpose.
            patch({
              enableOIDCKubeconfig: checked,
              ...(webTerminal && {webTerminalOptions: {enabled: false}}),
              ...(enableShareCluster && {enableShareCluster: false}),
              ...(disableAdminKubeconfig && {disableAdminKubeconfig: false}),
            })
          }
        />
        {!hasOidcKubeconfig && <Hint>This feature is disabled.</Hint>}
      </Setting>
      <Setting label="Enable etcd Backups" info="Enable etcd backup feature.">
        <Toggle
          label="Enable"
          checked={settings.enableEtcdBackup}
          onChange={enableEtcdBackup => patch({enableEtcdBackup})}
        />
      </Setting>
      <Setting
        label="Disable Admin Kubeconfig API endpoints"
        info="Disable the option to download admin kubeconfig through corresponding API endpoints."
      >
        <Toggle
          id="km-disabled-admin-kubeconfig-setting"
          label="Disable"
          checked={disableAdminKubeconfig}
          disabled={!enableOIDCKubeconfig}
          onChange={checked => patch({disableAdminKubeconfig: checked})}
        />
        {!enableOIDCKubeconfig && <Hint>This feature requires the OIDC kubeconfig feature to be enabled.</Hint>}
      </Setting>
      <Setting
        label="Disable Audit Webhook Backend"
        info="Hide the Audit Webhook Backend option in the cluster wizard and edit-cluster dialog for the selected datacenters. Users in these datacenters will not be able to configure an audit webhook backend."
      >
        <Field label="Datacenters">
          <MultiCombobox
            options={datacenters.map(({metadata}) => metadata?.name ?? '')}
            value={settings.disabledAuditWebhookBackendDCs ?? []}
            onValueChange={disabledAuditWebhookBackendDCs => patch({disabledAuditWebhookBackendDCs})}
          />
        </Field>
      </Setting>
      <Setting
        label="Enable WebTerminal"
        info='Show/Hide "Web Terminal" button on cluster details and allow/block web terminal pod access through terminal.'
      >
        <Toggle
          label="Enable"
          checked={webTerminal}
          disabled={!enableOIDCKubeconfig}
          onChange={enabled => patch({webTerminalOptions: {enabled}})}
        />
      </Setting>
      <Setting
        label="Enable WebTerminal Internet Access"
        info="Enable internet access for web terminal. On enabling/disabling this option will not affect existing terminal instances."
      >
        <Toggle
          label="Enable"
          checked={settings.webTerminalOptions?.enableInternetAccess}
          disabled={!enableOIDCKubeconfig}
          onChange={enableInternetAccess => patch({webTerminalOptions: {enableInternetAccess}})}
        />
      </Setting>
      <Setting
        label="Enable Share Cluster"
        info='Show/Hide "Share Cluster" button on cluster details and allow/block cluster sharing access with other users.'
      >
        <Toggle
          label="Enable"
          checked={enableShareCluster}
          disabled={!enableOIDCKubeconfig}
          onChange={checked => patch({enableShareCluster: checked})}
        />
      </Setting>
      {edition.isEnterprise && (
        <Setting label="Enable Cluster Backups" info="Enable the cluster backup feature.">
          <Toggle
            label="Enable"
            checked={settings.enableClusterBackups}
            onChange={enableClusterBackups => patch({enableClusterBackups})}
          />
        </Setting>
      )}
      {edition.isEnterprise && settings.enableClusterBackups && (
        <Setting
          label="Default Velero Checksum Algorithm"
          info="Select a default checksum algorithm which will be used for backup storage location."
        >
          <Field label="Default Checksum Algorithm">
            <Select
              items={CHECKSUM_ALGORITHMS}
              value={settings.clusterBackupOptions?.defaultChecksumAlgorithm ?? ''}
              onValueChange={value => patch({clusterBackupOptions: {defaultChecksumAlgorithm: value ?? ''}})}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CHECKSUM_ALGORITHMS.map(({value, label}) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </Setting>
      )}
      <Setting
        label="User Cluster Alertmanager"
        info='Domain name prefix on which the User Cluster Alertmanager is running. Seed name and the base domain under which KKP is running will be appended to it, e.g. for prefix "alertmanager" the final url would be "https://alertmanager.<seed-name>.<kkp-domain>"'
      >
        <SavedText
          label="User Cluster Alertmanager Prefix"
          value={settings.mlaAlertmanagerPrefix}
          onSave={mlaAlertmanagerPrefix => patch({mlaAlertmanagerPrefix})}
        />
      </Setting>
      <Setting
        label="User Cluster Grafana"
        info='Domain name prefix on which the User Cluster Grafana is running. Seed name and the base domain under which KKP is running will be appended to it, e.g. for prefix "grafana" the final url would be "https://grafana.<seed-name>.<kkp-domain>"'
      >
        <SavedText
          label="User Cluster Grafana Prefix"
          value={settings.mlaGrafanaPrefix}
          onSave={mlaGrafanaPrefix => patch({mlaGrafanaPrefix})}
        />
      </Setting>
    </>
  );
}

function Hint({children}: {children: ReactNode}): ReactNode {
  const {config, version} = useAppConfig();
  return (
    <p className="text-xs text-muted-foreground">
      {children}
      {!config.branding?.hide_documentation_links && (
        <>
          {' '}
          Visit the{' '}
          <a
            className="text-primary-tone underline"
            href={docsUrl(OIDC_DOCS, version)}
            target="_blank"
            rel="noopener noreferrer"
          >
            documentation
          </a>{' '}
          to learn more.
        </>
      )}
    </p>
  );
}

function Resources({settings, patch}: PartProps): ReactNode {
  const {annotations} = settings;
  const systems = settings.allowedOperatingSystems ?? {};
  // Without a selection, all are allowed.
  const allowed = OPERATING_SYSTEMS.map(([id]) => id as string).filter(
    id => Object.keys(systems).length === 0 || systems[id],
  );
  return (
    <>
      <Setting label="Machine Deployment">
        <SavedNumber
          id="km-initial-replicas-setting"
          label="Initial Replicas"
          value={settings.defaultNodeCount}
          max={50}
          onSave={defaultNodeCount => patch({defaultNodeCount})}
        />
      </Setting>
      <Setting
        label="Allowed Operating Systems"
        info="Allowed operating system shows if the operating system is allowed to be used with machine deployment, and it is only applicable to the supported operating systems for a cloud provider."
      >
        <ToggleGroup
          multiple
          className="h-auto w-fit flex-wrap"
          value={allowed}
          onValueChange={ids =>
            patch({
              allowedOperatingSystems: Object.fromEntries(OPERATING_SYSTEMS.map(([id]) => [id, ids.includes(id)])),
            })
          }
        >
          {OPERATING_SYSTEMS.map(([id, label]) => (
            // The last one cannot be turned off.
            <ToggleGroupItem key={id} value={id} disabled={allowed.length === 1 && allowed[0] === id}>
              <SystemName system={id}>{label}</SystemName>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </Setting>
      <Setting
        label="Static Labels"
        info="StaticLabels are a list of labels for the clusters. Default labels are added during cluster creation and can be deleted. Protected labels are also added during creation but cannot be deleted."
      >
        <StaticLabels labels={settings.staticLabels} onSave={staticLabels => patch({staticLabels})} />
      </Setting>
      <Setting
        label="Annotations"
        info="Global configurations for annotations for clusters, machine deployments, and nodes. Hidden annotations are not visible on UI and protected annotations are visible but cannot be updated or deleted."
      >
        <Tags
          label="Hidden Annotations"
          description="Use comma, space or enter key as the separator."
          value={annotations?.hiddenAnnotations}
          onChange={hiddenAnnotations => patch({annotations: {hiddenAnnotations}})}
        />
        <Tags
          label="Protected Annotations"
          description="Use comma, space or enter key as the separator. presetName is an internal KKP protected annotation and cannot be deleted."
          value={annotations?.protectedAnnotations}
          onChange={protectedAnnotations => patch({annotations: {protectedAnnotations}})}
        />
      </Setting>
      {edition.isEnterprise && (
        <Setting
          label="Admin Groups"
          info="Members of these OIDC groups are automatically granted administrator privileges when they log in. Matching is exact and case-sensitive. Removing a group here demotes only the users whose admin rights were granted through it."
        >
          <Tags
            label="Admin Groups"
            description="OIDC group names whose members become KKP administrators. Use comma, space or enter key as the separator."
            value={settings.adminGroups}
            onChange={adminGroups => patch({adminGroups})}
          />
        </Setting>
      )}
      <Setting label="Event Rate Limit" info="Configure default event rate limits for user clusters.">
        <EventRateLimit />
      </Setting>
    </>
  );
}

function ProviderDefaults({settings, patch}: PartProps): ReactNode {
  const {openStack, vmwareCloudDirector} = settings.providerConfiguration ?? {};
  return (
    <>
      <Setting label="OpenStack - Custom Disk" info="Used to enforce custom disks for OpenStack machines.">
        <Toggle
          id="km-openstack-enforce-custom-disk"
          label="Enforce Default"
          checked={openStack?.enforceCustomDisk}
          onChange={enforceCustomDisk => patch({providerConfiguration: {openStack: {enforceCustomDisk}}})}
        />
      </Setting>
      <Setting
        label="OpenStack - Image Discovery"
        info="When enabled, the image dropdown lists project-scoped OpenStack images filtered by their os_distro metadata. When disabled, only the datacenter preset image is offered."
      >
        <Toggle
          id="km-openstack-enable-image-discovery"
          label="Enable"
          checked={openStack?.enableImageDiscovery}
          onChange={enableImageDiscovery => patch({providerConfiguration: {openStack: {enableImageDiscovery}}})}
        />
      </Setting>
      <Setting
        label="VMware Cloud Director - Allowed IP Allocation Modes"
        info="Used to configure allowed IP address allocation modes for VMware Cloud Director VMs. If not set, all modes are allowed."
      >
        <Field label="IP Allocation Mode">
          <MultiCombobox
            options={IP_ALLOCATION_MODES}
            value={vmwareCloudDirector?.ipAllocationModes ?? []}
            onValueChange={ipAllocationModes =>
              patch({providerConfiguration: {vmwareCloudDirector: {ipAllocationModes}}})
            }
          />
        </Field>
      </Setting>
    </>
  );
}
