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
import {fill} from '@/test/forms';
import {openPage} from '@/test/render';
import {answer} from '@/test/requests';
import {ME, server, signedInAs} from '@/test/server';

const HEALTHY = Object.fromEntries(
  [
    'apiserver',
    'controller',
    'etcd',
    'scheduler',
    'machineController',
    'cloudProviderInfrastructure',
    'userClusterControllerManager',
  ].map(part => [part, 'HealthStatusUp']),
);
const CLUSTERS = '/api/v2/projects/p1/clusters';
const row = async (name: string): Promise<HTMLElement> => (await screen.findByText(name)).closest('tr')!;

beforeEach(() =>
  answer({
    '/api/v1/dc': [{metadata: {name: 'fra'}, spec: {country: 'DE', location: 'Frankfurt', seed: 's'}}],
    [CLUSTERS]: {
      errorMessage: 'The seed "x" is not reachable',
      clusters: [
        {id: 'c1', name: 'live', labels: {team: 'shop'}, spec: {version: '1.30.2', cloud: {dc: 'fra', aws: {}}}},
        {id: 'c2', name: 'old', spec: {version: '1.31.2', cloud: {dc: 'fra', anexia: {}}}},
      ],
    },
    [`${CLUSTERS}/c1/health`]: HEALTHY,
    [`${CLUSTERS}/c2/health`]: {},
    [`${CLUSTERS}/c1/machinedeployments`]: [{status: {replicas: 3, availableReplicas: 2, updatedReplicas: 3}}],
    '/api/v2/quotas': [],
    '/api/v2/projects/p1/etcdrestores': [{spec: {clusterId: 'c2'}, status: {phase: 'StsRebuilding'}}],
  }),
);

it('shows the clusters with their state and warnings', async () => {
  server.use(signedInAs({...ME, isAdmin: true}));
  openPage('/projects/p1/clusters', {config: {end_of_life: {'1.30.99': '2020-01-01'}}});
  const live = await row('live');
  await waitFor(() => expect(live).toHaveTextContent('liveRunningv1.30.2DE (Frankfurt)2 / 3 (updating)'));
  expect(within(live).getByRole('img', {name: 'AWS'})).toHaveAttribute('src', '/assets/images/clouds/aws.svg');
  expect(within(live).getByRole('img', {name: 'End of Life'})).toBeInTheDocument();
  expect(within(await row('old')).getByRole('img', {name: 'Deprecated'})).toBeInTheDocument();
  expect(screen.getByRole('link', {name: 'Check Seed Configuration'})).toHaveAttribute('href', '/settings/seeds');
  // There is no template.
  expect(screen.getByRole('button', {name: 'Create Clusters From Template'})).toBeDisabled();

  // The search looks at the labels too.
  await userEvent.type(screen.getByPlaceholderText('Search clusters'), 'shop');
  await waitFor(() => expect(screen.queryByText('old')).not.toBeInTheDocument());
  expect(screen.getByText('live')).toBeInTheDocument();
});

it('protects a cluster while a backup is restored', async () => {
  openPage('/projects/p1/clusters', {settings: {enableEtcdBackup: true}});
  const old = await row('old');
  await waitFor(() => expect(old).toHaveTextContent('Restoring'));
  expect(within(old).queryByRole('link')).not.toBeInTheDocument();
  expect(within(old).getByRole('button', {name: 'Delete Cluster'})).toBeDisabled();
});

it('does not let viewers create or delete clusters', async () => {
  server.use(signedInAs({...ME, projects: [{id: 'p1', group: 'viewers'}]}));
  openPage('/projects/p1/clusters');
  const live = await row('live');
  expect(within(live).getByRole('button', {name: 'Delete Cluster'})).toBeDisabled();
  expect(screen.getByRole('button', {name: 'Create Cluster'})).toBeDisabled();
});

it.each([
  [{enabled: false, enforced: false}, 'false'],
  [{enabled: true, enforced: true}, 'true'],
])('deletes a cluster with the cleanup options %o', async (cleanupOptions, expected) => {
  const sent: (string | null)[][] = [];
  server.use(
    http.delete(`*${CLUSTERS}/c1`, ({request: {headers}}) => {
      sent.push(['DeleteLoadBalancers', 'DeleteVolumes', 'DeleteRetainedVolumes'].map(name => headers.get(name)));
      return HttpResponse.json({});
    }),
  );
  const user = userEvent.setup();
  openPage('/projects/p1/clusters', {settings: {cleanupOptions}});
  const remove = within(await row('live')).getByRole('button', {name: 'Delete Cluster'});
  await waitFor(() => expect(remove).toBeEnabled());
  await user.click(remove);
  const dialog = await screen.findByRole('dialog');
  const confirm = within(dialog).getByRole('button', {name: 'Delete Cluster'});
  expect(confirm).toBeDisabled();
  const volumes = within(dialog).getByRole('checkbox', {name: /Cleanup connected volumes/});
  const retained = within(dialog).getByRole('checkbox', {name: /reclaim policy Retain/});
  if (cleanupOptions.enforced) {
    expect(volumes).toHaveAttribute('aria-disabled', 'true');
  } else {
    expect(dialog).toHaveTextContent('may result in leftover resources');
    // The decision about retained volumes does not survive a change.
    await user.click(volumes);
    await user.click(retained);
    expect(dialog).toHaveTextContent('will be lost permanently');
    await user.click(volumes);
    expect(retained).not.toBeChecked();
  }
  await fill(user, dialog, /Cluster Name/, 'live');
  await user.click(confirm);
  await screen.findByText('Deleting the live cluster');
  expect(sent).toEqual([[expected, expected, 'false']]);
});
