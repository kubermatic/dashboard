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

import {render, screen, waitFor, within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {http, HttpResponse} from 'msw';
import {MemoryRouter} from 'react-router';
import {beforeEach, expect, it} from 'vitest';
import type {ClusterTemplate} from '@/api/generated';
import {ME, server, signedInAs} from '@/test/server';
import {openPage} from '@/test/render';
import {createQueryClient} from '@/api/query';
import {AppProviders} from '@/app';
import {ClusterFromTemplateDialog} from './instance-dialog';

const template = (name: string, scope: string, rest: ClusterTemplate = {}): ClusterTemplate => ({
  id: `id-${name}`,
  name,
  scope,
  cluster: {spec: {cloud: {dc: 'fra', aws: {}}}},
  ...rest,
});
let templates: ClusterTemplate[];
let instances: unknown[];

beforeEach(() => {
  templates = [
    template('shared', 'global'),
    template('mine', 'user', {user: ME.email}),
    template('theirs', 'user', {user: 'lee@example.com'}),
    template('web', 'project', {
      cluster: {credential: 'aws-preset', spec: {cloud: {dc: 'gone', anexia: {}}}},
      nodeDeployment: {spec: {replicas: 3, template: {cloud: {}, operatingSystem: {flatcar: {}}, versions: {}}}},
    }),
  ];
  instances = [];
  server.use(
    http.get('*/api/v1/dc', () =>
      HttpResponse.json([{metadata: {name: 'fra'}, spec: {country: 'DE', location: 'Frankfurt', seed: 's'}}]),
    ),
    http.get('*/api/v2/projects/p1/clustertemplates', () => HttpResponse.json(templates)),
    http.get('*/api/v2/projects/p1/clustertemplates/:id', ({params}) =>
      HttpResponse.json(templates.find(({id}) => id === params.id)),
    ),
    http.delete('*/api/v2/projects/p1/clustertemplates/:id', ({params}) => {
      templates = templates.filter(({id}) => id !== params.id);
      return HttpResponse.json({});
    }),
    http.post('*/api/v2/projects/p1/clustertemplates/:id/instances', async ({params, request}) => {
      instances.push({id: params.id, body: await request.json()});
      return HttpResponse.json({}, {status: 201});
    }),
  );
});

const row = async (name: string): Promise<HTMLElement> =>
  (await screen.findByRole('cell', {name})).closest<HTMLElement>('tr')!;
const button = async (template: string, name: string): Promise<HTMLElement> =>
  within(await row(template)).getByRole('button', {name});
const EDIT = 'Edit Cluster Template';
const DELETE = 'Delete Cluster Template';
const CREATE = 'Create Cluster from Template';

it('shows the provider and the region', async () => {
  openPage('/projects/p1/clustertemplates');
  expect(await row('shared')).toHaveTextContent('global');
  expect(within(await row('shared')).getByRole('img', {name: 'AWS'})).toBeInTheDocument();
  await waitFor(async () => expect(await row('shared')).toHaveTextContent('DE (Frankfurt)'));
  expect(within(await row('web')).getByRole('img', {name: 'Deprecated'})).toBeInTheDocument();
});

it.each([
  ['an owner', ME, {shared: false, mine: true, theirs: false, web: true}, true],
  [
    'a viewer',
    {...ME, projects: [{id: 'p1', group: 'viewers'}]},
    {shared: false, mine: true, theirs: false, web: false},
    false,
  ],
  ['an administrator', {...ME, isAdmin: true, projects: []}, {shared: true, mine: true, theirs: true, web: true}, true],
])('lets %s change only some templates', async (_, user, expected, canCreate) => {
  server.use(signedInAs(user));
  openPage('/projects/p1/clustertemplates');
  // Only this one is allowed for everybody, so it tells that the user is known.
  await waitFor(async () => expect(await button('mine', DELETE)).toBeEnabled());
  for (const [name, allowed] of Object.entries(expected)) {
    expect((await button(name, EDIT)).hasAttribute('disabled')).toBe(!allowed);
    expect((await button(name, DELETE)).hasAttribute('disabled')).toBe(!allowed);
    expect((await button(name, CREATE)).hasAttribute('disabled')).toBe(!canCreate);
  }
  expect(screen.getByRole('button', {name: 'Create Cluster Template'}).hasAttribute('disabled')).toBe(!canCreate);
});

it('opens the wizard to create or edit a template', async () => {
  const create = openPage('/projects/p1/clustertemplates');
  await waitFor(() => expect(screen.getByRole('button', {name: 'Create Cluster Template'})).toBeEnabled());
  await userEvent.click(await button('web', EDIT));
  await waitFor(() =>
    expect(create.state.location).toMatchObject({
      pathname: '/projects/p1/wizard',
      search: '?clusterTemplateID=id-web',
      state: {mode: 'edit-cluster-template'},
    }),
  );
  // The address changes before the page does.
  await waitFor(() => expect(screen.queryByRole('heading', {name: 'Cluster Templates'})).not.toBeInTheDocument());
  await create.navigate(-1);
  await waitFor(() => expect(screen.getByRole('button', {name: 'Create Cluster Template'})).toBeEnabled());
  await userEvent.click(await screen.findByRole('button', {name: 'Create Cluster Template'}));
  await waitFor(() =>
    expect(create.state.location).toMatchObject({
      pathname: '/projects/p1/wizard',
      search: '',
      state: {mode: 'create-cluster-template'},
    }),
  );
});

it('creates clusters from a template', async () => {
  const user = userEvent.setup();
  const router = openPage('/projects/p1/clustertemplates');
  await waitFor(async () => expect(await button('web', CREATE)).toBeEnabled());
  await user.click(await button('web', CREATE));
  const dialog = await screen.findByRole('dialog');
  expect(dialog).toHaveTextContent('Create Clusters from web template');

  await user.click(within(dialog).getByRole('button', {name: 'Show cluster template details'}));
  expect(await within(dialog).findByRole('heading', {name: 'Initial Nodes'})).toBeInTheDocument();
  expect(within(dialog).getByRole('img', {name: 'Anexia'})).toBeInTheDocument();
  expect(dialog).toHaveTextContent('Presetaws-preset');
  expect(dialog).toHaveTextContent('Replicas3');
  expect(dialog).toHaveTextContent('No application selected.');

  const replicas = within(dialog).getByRole('textbox', {name: /Number of Clusters/});
  await user.clear(replicas);
  await user.click(within(dialog).getByRole('button', {name: 'Create Cluster'}));
  expect(await within(dialog).findByText('Number of Clusters is required.')).toBeInTheDocument();
  await user.type(replicas, '0');
  expect(await within(dialog).findByText('Minimum is 1.')).toBeInTheDocument();
  expect(instances).toEqual([]);

  await user.clear(replicas);
  await user.type(replicas, '2');
  await user.click(within(dialog).getByRole('button', {name: 'Create Cluster'}));
  expect(await screen.findByText('Created 2 instances from web template')).toBeInTheDocument();
  expect(instances).toEqual([{id: 'id-web', body: {replicas: 2}}]);
  await waitFor(() => expect(router.state.location.pathname).toBe('/projects/p1/clusters'));
});

it('opens the dialog for the template that the wizard has saved, once', async () => {
  const router = openPage('/projects/p1/sshkeys');
  await screen.findByText('No SSH keys available.');
  await router.navigate('/projects/p1/clustertemplates', {state: {createClusterFromTemplateID: 'id-web'}});
  const dialog = await screen.findByRole('dialog');
  expect(dialog).toHaveTextContent('Create Clusters from web template');
  expect(router.state.location.state).toBeNull();

  await userEvent.click(within(dialog).getByRole('button', {name: 'Customize Template'}));
  await waitFor(() =>
    expect(router.state.location).toMatchObject({
      pathname: '/projects/p1/wizard',
      search: '?clusterTemplateID=id-web',
      state: {mode: 'customize-cluster-template'},
    }),
  );
  await router.navigate(-1);
  await row('web');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('lets the user choose a template when none is given', async () => {
  const user = userEvent.setup();
  render(
    <AppProviders config={{config: {}, groups: {}, version: {}}} queryClient={createQueryClient(() => false)}>
      <MemoryRouter>
        <ClusterFromTemplateDialog projectId="p1" onClose={() => undefined} />
      </MemoryRouter>
    </AppProviders>,
  );
  await user.click(await screen.findByRole('button', {name: 'Create Cluster'}));
  expect(await screen.findByText('Required')).toBeInTheDocument();
  await user.click(screen.getByRole('combobox', {name: /Cluster Template/}));
  await user.click(await screen.findByRole('option', {name: 'mine'}));
  await user.click(screen.getByRole('button', {name: 'Create Cluster'}));
  await waitFor(() => expect(instances).toEqual([{id: 'id-mine', body: {replicas: 1}}]));
});

it('deletes a template after a confirmation', async () => {
  openPage('/projects/p1/clustertemplates');
  await waitFor(async () => expect(await button('web', DELETE)).toBeEnabled());
  await userEvent.click(await button('web', DELETE));
  const dialog = await screen.findByRole('alertdialog');
  expect(dialog).toHaveTextContent('Delete web cluster template permanently?');
  await userEvent.click(within(dialog).getByRole('button', {name: 'Delete'}));
  expect(await screen.findByText('Deleting the web cluster template')).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByRole('cell', {name: 'web'})).not.toBeInTheDocument());
});
