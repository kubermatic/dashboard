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
import {choose, fill} from '@/test/forms';
import {openPage} from '@/test/render';
import {answer, record} from '@/test/requests';
import {ME, server, signedInAs} from '@/test/server';
import {API, CLUSTERS, mockExternal, recordHeaders} from '../external/test-helpers';

const PAGE = '/projects/p1/externalclusters';

beforeEach(() =>
  answer({
    [CLUSTERS]: [
      {
        id: 'x1',
        name: 'shop',
        labels: {env: 'test'},
        cloud: {eks: {region: 'eu-central-1'}},
        status: {state: 'Running'},
      },
      {
        id: 'x2',
        name: 'lost',
        labels: {'is-imported': 'true'},
        cloud: {bringYourOwn: {}},
        status: {state: 'Error', statusMessage: 'no route to host'},
      },
      {
        id: 'x3',
        name: 'metal',
        cloud: {kubeOne: {providerName: 'hetzner'}},
        spec: {version: '1.33.1'},
        status: {state: 'Running'},
      },
    ],
  }),
);

it('lists the clusters with their state', async () => {
  const user = userEvent.setup();
  openPage(PAGE);
  expect(await screen.findByRole('link', {name: 'shop'})).toHaveAttribute(
    'href',
    '/projects/p1/clusters/externalclusters/x1',
  );
  const lost = screen.getByRole('row', {name: /lost/});
  expect(lost).toHaveTextContent('Imported');
  expect(lost).toHaveTextContent('no route to host');
  expect(within(lost).queryByRole('link')).not.toBeInTheDocument();
  // KKP does not own an imported cluster.
  expect(within(lost).queryByRole('button', {name: 'Delete Cluster'})).not.toBeInTheDocument();
  expect(screen.queryByText('metal')).not.toBeInTheDocument();

  await user.type(screen.getByPlaceholderText('Search external clusters'), 'env');
  await waitFor(() => expect(screen.queryByText('lost')).not.toBeInTheDocument());
  expect(screen.getByText('shop')).toBeInTheDocument();
});

it('does not let viewers change anything', async () => {
  server.use(signedInAs({...ME, projects: [{id: 'p1', group: 'viewers'}]}));
  openPage(PAGE);
  await screen.findByText('shop');
  for (const name of ['Import External Cluster', 'Create External Cluster', 'Delete Cluster']) {
    expect(screen.getByRole('button', {name})).toBeDisabled();
  }
  screen.getAllByRole('button', {name: 'Disconnect Cluster'}).forEach(button => expect(button).toBeDisabled());
});

it('disconnects a cluster', async () => {
  const sent = recordHeaders('delete', API, ['action']);
  const user = userEvent.setup();
  openPage(PAGE);
  await user.click(
    within(await screen.findByRole('row', {name: /shop/})).getByRole('button', {name: 'Disconnect Cluster'}),
  );
  const dialog = await screen.findByRole('alertdialog');
  await user.click(within(dialog).getByRole('button', {name: 'Disconnect'}));
  expect(await screen.findByText('Disconnected the shop cluster')).toBeInTheDocument();
  expect(sent).toEqual([{headers: {action: 'disconnect'}}]);
});

it('deletes a cluster', async () => {
  answer({[`${API}/machinedeployments`]: []});
  const sent = recordHeaders('delete', API, ['action']);
  const user = userEvent.setup();
  openPage(PAGE);
  await user.click(await screen.findByRole('button', {name: 'Delete Cluster'}));
  const dialog = await screen.findByRole('dialog');
  await waitFor(() => expect(within(dialog).getByRole('button', {name: 'Delete Cluster'})).toBeEnabled());
  await fill(user, dialog, /^Cluster Name/, 'shop');
  await user.click(within(dialog).getByRole('button', {name: 'Delete Cluster'}));
  expect(await screen.findByText('Deleting the shop cluster')).toBeInTheDocument();
  expect(sent).toEqual([{headers: {action: 'delete'}}]);
});

it('does not delete a cluster of EKS with node groups', async () => {
  answer({[`${API}/machinedeployments`]: [{id: 'g1', name: 'group-1'}]});
  const user = userEvent.setup();
  openPage(PAGE);
  await user.click(await screen.findByRole('button', {name: 'Delete Cluster'}));
  const dialog = await screen.findByRole('dialog');
  expect(await within(dialog).findByText(/nodegroups attached \(group-1\)/)).toHaveTextContent(
    'Please delete nodegroups before',
  );
  expect(within(dialog).getByRole('button', {name: 'Delete Cluster'})).toBeDisabled();
});

it('connects any cluster with its kubeconfig', async () => {
  const sent = record('post', CLUSTERS, {id: 'x1', name: 'mine', cloud: {bringYourOwn: {}}});
  mockExternal({name: 'mine', cloud: {bringYourOwn: {}}, status: {state: 'Running'}});
  const user = userEvent.setup();
  const router = openPage(PAGE);
  await user.click(await screen.findByRole('button', {name: 'Import External Cluster'}));
  const dialog = await screen.findByRole('dialog');
  await user.click(within(dialog).getByRole('button', {name: 'Any provider'}));
  await user.click(within(dialog).getByRole('button', {name: 'Add External Cluster'}));
  expect(await within(dialog).findAllByText('Required')).toHaveLength(2);
  await fill(user, dialog, /^Name/, 'mine');
  await fill(user, dialog, /^Kubeconfig/, 'kind: Config');
  await user.click(within(dialog).getByRole('button', {name: 'Add External Cluster'}));
  await waitFor(() => expect(router.state.location.pathname).toBe('/projects/p1/clusters/externalclusters/x1'));
  expect(sent[0]!.body).toEqual({name: 'mine', kubeconfig: btoa('kind: Config')});
});

it('imports a cluster of a cloud provider with a preset', async () => {
  answer({
    '/api/v2/projects/p1/providers/gke/presets': {items: [{name: 'team'}]},
    '/api/v2/projects/p1/providers/gke/clusters': [
      {name: 'old', zone: 'z1', imported: true},
      {name: 'new', zone: 'z2'},
    ],
  });
  const sent = recordHeaders('post', CLUSTERS, ['credential'], {id: 'x1', name: 'new', cloud: {gke: {}}});
  mockExternal({name: 'new', cloud: {gke: {}}, status: {state: 'Provisioning'}});
  const user = userEvent.setup();
  openPage(PAGE);
  await user.click(await screen.findByRole('button', {name: 'Import External Cluster'}));
  const dialog = await screen.findByRole('dialog');
  await user.click(within(dialog).getByRole('button', {name: 'GKE'}));
  await waitFor(() => expect(within(dialog).getByRole('combobox', {name: 'Provider Preset'})).toBeEnabled());
  await choose(user, dialog, 'Provider Preset', 'team');
  expect(await within(dialog).findByText('Imported already: old / z1')).toBeInTheDocument();
  await choose(user, dialog, /^Cluster/, 'new / z2');
  await user.click(within(dialog).getByRole('button', {name: 'Import Cluster'}));
  expect(await screen.findByText('Added the new cluster')).toBeInTheDocument();
  expect(sent).toEqual([{headers: {credential: 'team'}, body: {name: 'new', cloud: {gke: {name: 'new', zone: 'z2'}}}}]);
});

it('lists KubeOne clusters on their own page', async () => {
  const user = userEvent.setup();
  const router = openPage('/projects/p1/kubeoneclusters');
  const row = await screen.findByRole('row', {name: /metal/});
  expect(within(row).getByRole('img', {name: 'Hetzner'})).toBeInTheDocument();
  expect(row).toHaveTextContent('1.33.1');
  expect(screen.queryByText('shop')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', {name: 'Import KubeOne Cluster'}));
  await waitFor(() => expect(router.state.location.pathname).toBe('/projects/p1/kubeone-wizard'));
});
