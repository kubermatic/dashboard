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
import type {Cluster} from '@/api/generated';
import {fill} from '@/test/forms';
import {renderPart} from '@/test/render';
import {answer, record} from '@/test/requests';
import {server} from '@/test/server';
import {API} from '../../test-cluster';
import {EditClusterDialog} from './edit-dialog';

const CLUSTER = {
  id: 'c1',
  name: 'web',
  labels: {project: 'p', team: 'shop'},
  inheritedLabels: {project: 'p'},
  spec: {
    version: '1.31.0',
    cloud: {dc: 'fra', hetzner: {}},
    clusterNetwork: {konnectivityEnabled: true},
    encryptionConfiguration: {enabled: true},
  },
} as unknown as Cluster;

beforeEach(() =>
  answer({
    '/api/v1/dc': [{metadata: {name: 'fra'}, spec: {seed: 's', enforceAuditLogging: true}}],
    '/api/v2/seeds/s/settings': {mla: {user_cluster_mla_enabled: true}},
    '/api/v2/userclusterconfig/admissionplugins': {},
    '/api/v1/admission/plugins/1.31.0': ['PodNodeSelector'],
    '/api/v1/labels/system': {cluster: ['worker-name']},
  }),
);

it('saves the settings of a cluster', async () => {
  const user = userEvent.setup();
  const sent = record('patch', API);
  renderPart(<EditClusterDialog projectId="p1" cluster={CLUSTER} onClose={() => undefined} />, {
    settings: {mlaOptions: {loggingEnforced: true}},
  });
  await screen.findByLabelText(/^Name/);
  const dialog = screen.getByRole('dialog');
  const box = (label: string): HTMLElement => within(dialog).getByRole('checkbox', {name: label});
  for (const locked of ['Konnectivity', 'Audit Logging', 'User Cluster Logging']) {
    expect(box(locked)).toHaveAttribute('aria-disabled', 'true');
  }
  expect(dialog).toHaveTextContent('project: p');
  expect(within(dialog).queryByRole('checkbox', {name: 'Kubernetes Dashboard'})).not.toBeInTheDocument();
  expect(within(dialog).queryByLabelText(/Encryption Key/)).not.toBeInTheDocument();

  const save = within(dialog).getByRole('button', {name: 'Save Changes'});
  await fill(user, dialog, /^Name/, 'ab');
  await user.click(save);
  expect(dialog).toHaveTextContent('Name must be at least 3 characters.');

  await fill(user, dialog, /^Name/, 'shop');
  await user.click(box('User Cluster Monitoring'));
  await user.click(box('Kyverno Policy Management'));
  await user.click(save);
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]!.url).toBe(`${API}?skip_kubelet_version_validation=true`);
  expect(sent[0]!.body).toMatchObject({
    name: 'shop',
    labels: {project: 'p', team: 'shop'},
    spec: {
      auditLogging: {enabled: true},
      encryptionConfiguration: {enabled: true},
      kyverno: {enabled: true},
      mla: {loggingEnabled: false, monitoringEnabled: true},
    },
  });
});

it('opens without the settings of the seed when they cannot be loaded', async () => {
  server.use(http.get('*/api/v2/seeds/s/settings', () => new HttpResponse(null, {status: 404})));
  renderPart(<EditClusterDialog projectId="p1" cluster={CLUSTER} onClose={() => undefined} />, {settings: {}});
  expect(await screen.findByLabelText(/^Name/)).toHaveValue('web');
  expect(screen.queryByRole('checkbox', {name: 'User Cluster Logging'})).not.toBeInTheDocument();
});
