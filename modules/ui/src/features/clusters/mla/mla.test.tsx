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
import {beforeEach, expect, it} from 'vitest';
import {encodeBase64} from '@/lib/base64';
import {choose, fill} from '@/test/forms';
import {renderPart} from '@/test/render';
import {answer, record} from '@/test/requests';
import {ME, server, signedInAs} from '@/test/server';
import {API, CLUSTER, clusterAnswers} from '../test-cluster';
import {ClusterMla} from './cluster-mla';
import {missingExporters} from './links';

const CONFIG = `${API}/alertmanager/config`;
const GROUPS = `${API}/rulegroups`;
const MONITORED = {...CLUSTER, spec: {...CLUSTER.spec, mla: {monitoringEnabled: true}}};

beforeEach(() => {
  answer({
    '/api/v1/dc': [{metadata: {name: 'fra'}, spec: {seed: 'europe'}}],
    '/api/v2/seeds/europe/settings': {seedDNSOverwrite: 'eu'},
    '/api/v1/projects/p1': {id: 'p1', name: 'shop', annotations: {'mla.k8c.io/organization': '7'}},
  });
  clusterAnswers({
    '/alertmanager/config': {spec: {config: encodeBase64('route: {receiver: ä}\n')}},
    '/rulegroups': [
      {name: 'cpu', type: 'Metrics', data: encodeBase64('name: cpu\n')},
      {name: 'global', type: 'Logs', isDefault: true},
    ],
    '/addons': [{id: 'node-exporter', name: 'node-exporter'}],
    '/applicationinstallations': [],
  });
});

it('links to the tools of the seed', async () => {
  renderPart(<ClusterMla projectId="p1" cluster={MONITORED} />, {
    settings: {mlaAlertmanagerPrefix: 'alerts', mlaGrafanaPrefix: 'grafana'},
    config: {mla_links_domain: 'kkp.example.com'},
  });
  expect(await screen.findByRole('link', {name: 'Open Alertmanager UI'})).toHaveAttribute(
    'href',
    'https://alerts.eu.kkp.example.com/c1',
  );
  await waitFor(() =>
    expect(screen.getByRole('link', {name: 'Open Grafana UI'})).toHaveAttribute(
      'href',
      'https://grafana.eu.kkp.example.com/?orgId=7',
    ),
  );
  expect(await screen.findByText(/make sure the kube-state-metrics application is deployed/)).toBeInTheDocument();
});

it('names the missing exporters', () => {
  expect(missingExporters([])).toBe(
    'To see node-related metrics and Kubernetes workload metrics in Grafana dashboards, ' +
      'make sure the node-exporter and kube-state-metrics applications are deployed in this cluster.',
  );
  expect(missingExporters(['node-exporter', 'kube-state-metrics'])).toBeUndefined();
});

it('changes and resets the Alertmanager config', async () => {
  const updates = record('put', CONFIG);
  const resets = record('delete', CONFIG);
  const user = userEvent.setup();
  renderPart(<ClusterMla projectId="p1" cluster={CLUSTER} />);
  const edit = await screen.findByRole('button', {name: 'Edit Alertmanager Config'});
  await waitFor(() => expect(edit).toBeEnabled());
  expect(screen.queryByRole('link', {name: /Grafana/})).not.toBeInTheDocument();
  await user.click(edit);
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByLabelText(/^Config/)).toHaveValue('route: {receiver: ä}\n');
  await fill(user, dialog, /^Config/, 'route: {receiver: ö}');
  await user.click(within(dialog).getByRole('button', {name: 'Save Changes'}));
  expect(await screen.findByText('Updated the Alertmanager Config')).toBeInTheDocument();
  expect(updates[0]?.body).toEqual({spec: {config: encodeBase64('route: {receiver: ö}')}});

  await user.click(screen.getByRole('button', {name: 'Reset Alertmanager Config'}));
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', {name: 'Reset'}));
  expect(await screen.findByText('Reset the Alertmanager config to the default value')).toBeInTheDocument();
  expect(resets).toHaveLength(1);
});

it('manages rule groups', async () => {
  const created = record('post', GROUPS);
  const updated = record('put', `${GROUPS}/cpu`);
  const deleted = record('delete', `${GROUPS}/cpu`);
  const user = userEvent.setup();
  renderPart(<ClusterMla projectId="p1" cluster={CLUSTER} />);
  const row = within(await screen.findByRole('row', {name: /cpu Metrics/}));
  const byAdmin = within(screen.getByRole('row', {name: /global Admin Rule Group Logs/}));
  expect(byAdmin.getByRole('button', {name: 'Edit Rule Group'})).toBeDisabled();
  expect(byAdmin.getByRole('button', {name: 'Delete Rule Group'})).toBeDisabled();

  await user.click(screen.getByRole('button', {name: 'Add Rule Group'}));
  const adding = await screen.findByRole('dialog', {name: 'Add Rule Group'});
  await choose(user, adding, /^Type/, 'Logs');
  await fill(user, adding, /^Data/, 'rules: []');
  await user.click(within(adding).getByRole('button', {name: 'Add Rule Group'}));
  expect(await within(adding).findByText('The rule group needs a name.')).toBeInTheDocument();
  await fill(user, adding, /^Data/, 'name: errors');
  await user.click(within(adding).getByRole('button', {name: 'Add Rule Group'}));
  expect(await screen.findByText('Created the errors Rule Group')).toBeInTheDocument();
  expect(created[0]?.body).toEqual({name: 'errors', type: 'Logs', data: encodeBase64('name: errors')});

  await user.click(row.getByRole('button', {name: 'Edit Rule Group'}));
  const editing = await screen.findByRole('dialog', {name: 'Edit Rule Group'});
  await fill(user, editing, /^Data/, 'name: cpu # new');
  await user.click(within(editing).getByRole('button', {name: 'Save Changes'}));
  expect(await screen.findByText('Updated the cpu Rule Group')).toBeInTheDocument();
  expect(updated[0]?.body).toEqual({name: 'cpu', type: 'Metrics', data: encodeBase64('name: cpu # new')});

  await user.click(row.getByRole('button', {name: 'Delete Rule Group'}));
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', {name: 'Delete'}));
  expect(await screen.findByText('Deleting the cpu Rule Group')).toBeInTheDocument();
  expect(deleted).toHaveLength(1);
});

it('does not let viewers change anything', async () => {
  server.use(signedInAs({...ME, projects: [{id: 'p1', group: 'viewers'}]}));
  renderPart(<ClusterMla projectId="p1" cluster={CLUSTER} />);
  expect(await screen.findByRole('row', {name: /cpu Metrics/})).toBeInTheDocument();
  for (const name of ['Add Rule Group', 'Edit Alertmanager Config', 'Reset Alertmanager Config']) {
    expect(screen.getByRole('button', {name})).toBeDisabled();
  }
});
