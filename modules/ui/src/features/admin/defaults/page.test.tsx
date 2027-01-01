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

import {screen, waitFor, within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {http, HttpResponse} from 'msw';
import {beforeEach, expect, it} from 'vitest';
import type {GlobalSettings} from '@/api/generated';
import {server} from '@/test/server';
import {openAdminPage, recordSettings} from '../test-helpers';

const GATES = {oidcKubeCfgEndpoint: true, openIDAuthPlugin: true};
const setGates = (gates: object): void => server.use(http.get('*/api/v2/featuregates', () => HttpResponse.json(gates)));
let rateLimits: object;
let rateLimitBodies: unknown[];

beforeEach(() => {
  rateLimits = {};
  rateLimitBodies = [];
  setGates(GATES);
  server.use(
    http.get('*/api/v1/dc', () => HttpResponse.json([{metadata: {name: 'fra'}}, {metadata: {name: 'ber'}}])),
    http.get('*/api/v1/labels/system', () => HttpResponse.json({cluster: ['worker-name']})),
    http.get('*/api/v2/userclusterconfig/admissionplugins', () => HttpResponse.json(rateLimits)),
    http.patch('*/api/v2/userclusterconfig/admissionplugins', async ({request}) => {
      rateLimits = (await request.json()) as object;
      rateLimitBodies.push(rateLimits);
      return HttpResponse.json(rateLimits);
    }),
  );
});

const group = async (name: string): Promise<ReturnType<typeof within>> =>
  within(await screen.findByRole('group', {name}));

function open(settings: GlobalSettings = {}): GlobalSettings[] {
  const patches = recordSettings(settings);
  openAdminPage('/settings/defaults', settings);
  return patches;
}

it('saves only the switch that was changed', async () => {
  const patches = open({
    cleanupOptions: {enabled: true, enforced: false},
    mlaOptions: {loggingEnabled: true},
    webTerminalOptions: {enabled: true, additionalEnvironmentVariables: [{name: 'A'}]},
    enableOIDCKubeconfig: true,
  });
  const cleanup = await group('Cleanup on Cluster Deletion');
  expect(cleanup.getByRole('switch', {name: 'Enable by Default'})).toBeChecked();
  await userEvent.click(cleanup.getByRole('switch', {name: 'Enforce Default'}));
  const click = async (name: string, toggle: string): Promise<void> =>
    userEvent.click((await group(name)).getByRole('switch', {name: toggle}));
  await click('OPA Integration', 'Enable by Default');
  await click('User Cluster Logging', 'Enable by Default');
  await click('User Cluster Monitoring', 'Enforce Default');
  await click('Auto Upgrades Machine Deployments', 'Enable by Default');
  await click('Enable etcd Backups', 'Enable');
  await click('Enable WebTerminal Internet Access', 'Enable');
  await click('OpenStack - Image Discovery', 'Enable');
  await waitFor(() =>
    expect(patches).toEqual([
      {cleanupOptions: {enforced: true}},
      {opaOptions: {enabled: true}},
      {mlaOptions: {loggingEnabled: false}},
      {mlaOptions: {monitoringEnforced: true}},
      {machineDeploymentOptions: {autoUpdatesEnabled: true}},
      {enableEtcdBackup: true},
      {webTerminalOptions: {enableInternetAccess: true}},
      {providerConfiguration: {openStack: {enableImageDiscovery: true}}},
    ]),
  );
  expect(await screen.findAllByText('Updated the admin settings')).not.toHaveLength(0);
});

it('takes a change back when the API refuses it', async () => {
  server.use(
    http.get('*/api/v1/admin/settings', () => HttpResponse.json({opaOptions: {enabled: false}})),
    http.patch('*/api/v1/admin/settings', () => HttpResponse.json({error: {message: 'no way'}}, {status: 400})),
  );
  openAdminPage('/settings/defaults', {opaOptions: {enabled: false}});
  const toggle = (await group('OPA Integration')).getByRole('switch', {name: 'Enable by Default'});
  await userEvent.click(toggle);
  expect(await screen.findAllByText('no way')).not.toHaveLength(0);
  await waitFor(() => expect(toggle).not.toBeChecked());
});

it('turns off what depends on the OIDC kubeconfig', async () => {
  const patches = open({
    enableOIDCKubeconfig: true,
    webTerminalOptions: {enabled: true},
    enableShareCluster: true,
    disableAdminKubeconfig: true,
  });
  await userEvent.click((await group('Enable OIDC Kubeconfig')).getByRole('switch'));
  await waitFor(() =>
    expect(patches).toEqual([
      {
        enableOIDCKubeconfig: false,
        webTerminalOptions: {enabled: false},
        enableShareCluster: false,
        disableAdminKubeconfig: false,
      },
    ]),
  );
  expect((await group('Enable Share Cluster')).getByRole('switch')).toHaveAttribute('aria-disabled', 'true');
  expect((await group('Enable WebTerminal')).getByRole('switch')).toHaveAttribute('aria-disabled', 'true');
  expect((await group('Disable Admin Kubeconfig API endpoints')).getByRole('switch')).toHaveAttribute(
    'aria-disabled',
    'true',
  );
});

it('turns the Kubernetes Dashboard off when the feature gates are missing', async () => {
  setGates({oidcKubeCfgEndpoint: true});
  const patches = open({enableDashboard: true, enableOIDCKubeconfig: true});
  await waitFor(() => expect(patches).toEqual([{enableDashboard: false}]));
  const dashboard = await group('Enable Kubernetes Dashboard');
  expect(dashboard.getByRole('switch')).toHaveAttribute('aria-disabled', 'true');
  expect(dashboard.getByRole('link', {name: 'documentation'})).toBeInTheDocument();
  expect((await group('Enable OIDC Kubeconfig')).getByRole('switch')).not.toHaveAttribute('aria-disabled');
});

it('sends all operating systems when nothing was stored, and keeps the last one', async () => {
  const patches = open();
  const systems = await group('Allowed Operating Systems');
  await userEvent.click(systems.getByRole('button', {name: 'RHEL'}));
  for (const name of ['Flatcar', 'Amazon Linux 2', 'Rocky Linux']) {
    await userEvent.click(systems.getByRole('button', {name}));
  }
  await waitFor(() =>
    expect(patches).toEqual([
      {allowedOperatingSystems: {ubuntu: true, flatcar: true, amzn2: true, rhel: false, rockylinux: true}},
      {allowedOperatingSystems: {flatcar: false}},
      {allowedOperatingSystems: {amzn2: false}},
      {allowedOperatingSystems: {rockylinux: false}},
    ]),
  );
  expect(systems.getByRole('button', {name: 'Ubuntu'})).toBeDisabled();
});

it('sends lists as a whole', async () => {
  const patches = open({
    annotations: {hiddenAnnotations: ['a', 'b'], protectedAnnotations: ['presetName']},
    adminGroups: ['ops', 'dev'],
    disabledAuditWebhookBackendDCs: ['ber'],
    providerConfiguration: {vmwareCloudDirector: {ipAllocationModes: ['DHCP', 'POOL']}},
  });
  await userEvent.click(await screen.findByRole('textbox', {name: 'Hidden Annotations'}));
  await userEvent.paste('c, d');
  await userEvent.tab();
  await userEvent.click((await group('Admin Groups')).getByRole('button', {name: 'Remove ops'}));
  await userEvent.click(screen.getByRole('combobox', {name: 'Datacenters'}));
  await userEvent.click(await screen.findByRole('option', {name: 'fra'}));
  await userEvent.keyboard('{Escape}');
  await userEvent.click(screen.getByRole('button', {name: 'Remove POOL'}));
  await waitFor(() =>
    expect(patches).toEqual([
      {annotations: {hiddenAnnotations: ['a', 'b', 'c', 'd']}},
      {adminGroups: ['dev']},
      {disabledAuditWebhookBackendDCs: ['ber', 'fra']},
      {providerConfiguration: {vmwareCloudDirector: {ipAllocationModes: ['DHCP']}}},
    ]),
  );
});

it('saves texts, numbers and the checksum algorithm', async () => {
  const patches = open({enableClusterBackups: true, defaultNodeCount: 1, mlaGrafanaPrefix: 'grafana'});
  await userEvent.type(await screen.findByRole('textbox', {name: 'User Cluster Alertmanager Prefix'}), 'alerts{Enter}');
  await userEvent.clear(screen.getByRole('textbox', {name: 'User Cluster Grafana Prefix'}));
  await userEvent.tab();
  const replicas = await screen.findByLabelText(/^Initial Replicas/, {selector: 'input'});
  await userEvent.clear(replicas);
  await userEvent.type(replicas, '99');
  await userEvent.tab();
  await userEvent.click(screen.getByRole('combobox', {name: 'Default Checksum Algorithm'}));
  await userEvent.click(await screen.findByRole('option', {name: 'SHA256'}));
  await waitFor(() =>
    expect(patches).toEqual([
      {mlaAlertmanagerPrefix: 'alerts'},
      {mlaGrafanaPrefix: ''},
      {defaultNodeCount: 50},
      {clusterBackupOptions: {defaultChecksumAlgorithm: 'SHA256'}},
    ]),
  );
});

it('saves static labels when they are complete and valid', async () => {
  const team = {key: 'team', values: ['a', 'b'], default: true, protected: false};
  const patches = open({staticLabels: [team]});
  const labels = await group('Static Labels');
  await userEvent.click(labels.getByRole('button', {name: 'Add Label'}));
  const keys = (): HTMLElement => labels.getAllByRole('textbox', {name: 'Key'})[1]!;
  const enterKey = async (key: string): Promise<void> => {
    await userEvent.clear(keys());
    await userEvent.type(keys(), key);
    await userEvent.tab();
  };
  await enterKey('team');
  expect(labels.getAllByText('Key is not unique.')).not.toHaveLength(0);
  await enterKey('worker-name');
  expect(labels.getByText('Restricted label name.')).toBeInTheDocument();
  await enterKey('no spaces');
  expect(labels.getByText('Name not allowed.')).toBeInTheDocument();
  await enterKey('env');
  await userEvent.type(labels.getAllByRole('textbox', {name: 'Values'})[1]!, '-bad ');
  expect(labels.getByText('Value not allowed.')).toBeInTheDocument();
  expect(patches).toEqual([]);

  await userEvent.click(labels.getByRole('button', {name: 'Remove -bad'}));
  await userEvent.type(labels.getAllByRole('textbox', {name: 'Values'})[1]!, 'prod,');
  await userEvent.click(labels.getAllByRole('switch', {name: 'Protected'})[1]!);
  expect(labels.getAllByRole('switch', {name: 'Default'})[1]).toHaveAttribute('aria-disabled', 'true');
  await userEvent.click(labels.getByRole('button', {name: 'Delete label team'}));
  const env = {key: 'env', values: ['prod'], default: false, protected: false};
  const secured = {...env, default: true, protected: true};
  await waitFor(() =>
    expect(patches).toEqual([{staticLabels: [team, env]}, {staticLabels: [team, secured]}, {staticLabels: [secured]}]),
  );
});

it('sends the event rate limits as a whole', async () => {
  const limit = {qps: 50, burst: 100, cacheSize: 4096};
  open();
  const limits = await group('Event Rate Limit');
  await userEvent.click(await limits.findByRole('switch', {name: 'Default'}));
  await userEvent.click(await limits.findByRole('button', {name: 'Add Namespace limit'}));
  await userEvent.click(await limits.findByRole('button', {name: 'Add User limit'}));
  await userEvent.click(limits.getByRole('switch', {name: 'Enforce'}));
  expect(limits.getByRole('switch', {name: 'Default'})).toHaveAttribute('aria-disabled', 'true');
  const burst = limits.getAllByRole('textbox', {name: /Burst/})[0]!;
  await userEvent.clear(burst);
  await userEvent.type(burst, '7');
  await userEvent.tab();
  await userEvent.click(limits.getByRole('button', {name: 'Delete User limit'}));
  await waitFor(() => expect(limits.getByRole('button', {name: 'Delete Namespace limit'})).toBeDisabled());
  const on = {enabled: true, enforced: false};
  const enforced = {enabled: true, enforced: true};
  await waitFor(() =>
    expect(rateLimitBodies).toEqual(
      [
        {...on, defaultConfig: {}},
        {...on, defaultConfig: {namespace: limit}},
        {...on, defaultConfig: {namespace: limit, user: limit}},
        {...enforced, defaultConfig: {namespace: limit, user: limit}},
        {...enforced, defaultConfig: {namespace: {...limit, burst: 7}, user: limit}},
        {...enforced, defaultConfig: {namespace: {...limit, burst: 7}}},
      ].map(eventRateLimit => ({eventRateLimit})),
    ),
  );
});
