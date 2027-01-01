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
import {http, HttpResponse, type JsonBodyType} from 'msw';
import {beforeEach, expect, it, vi} from 'vitest';
import type {GlobalSettings, Project, User} from '@/api/generated';
import {subscribe} from '@/api/live';
import {ME, PROJECT, server, signedInAs} from '@/test/server';
import {openPage} from '@/test/render';

vi.mock('@/api/live', () => ({subscribe: vi.fn()}));

const STORED = {
  ...PROJECT,
  labels: {team: 'shop'},
  // The administrator has disabled RHEL after this project was created.
  spec: {allowedOperatingSystems: {ubuntu: true, rhel: true}},
};
let requests: {method: string; path: string; body?: JsonBodyType}[];

function setup(options: {projects?: Project[]; settings?: GlobalSettings; me?: User} = {}): void {
  const settings = {allowedOperatingSystems: {ubuntu: true, flatcar: true, rhel: false}, ...options.settings};
  vi.mocked(subscribe).mockImplementation((path, onMessage) => {
    if (path === '/admin/settings') {
      onMessage(settings as never);
    }
    return () => {};
  });
  server.use(
    signedInAs(options.me ?? ME),
    http.get('*/api/v1/projects', () => HttpResponse.json(options.projects ?? [STORED])),
  );
  openPage('/projects');
}

async function openDialog(button: string): Promise<ReturnType<typeof within>> {
  const element = await screen.findByRole('button', {name: button});
  await waitFor(() => expect(element).toBeEnabled());
  await userEvent.click(element);
  return within(await screen.findByRole(/Delete/.test(button) ? 'alertdialog' : 'dialog'));
}

beforeEach(() => {
  requests = [];
  const record = async ({request}: {request: Request}): Promise<Response> => {
    const text = await request.text();
    const body = text ? (JSON.parse(text) as JsonBodyType) : undefined;
    requests.push({method: request.method, path: new URL(request.url).pathname, body});
    return HttpResponse.json(body ?? {});
  };
  server.use(
    http.get('*/api/v1/labels/system', () => HttpResponse.json({project: ['project-id']})),
    http.post('*/api/v1/projects', record),
    http.put('*/api/v1/projects/p1', record),
    http.delete('*/api/v1/projects/p1', record),
  );
});

it('creates a project with labels and the enabled operating systems', async () => {
  setup();
  const dialog = await openDialog('Add Project');
  const submit = dialog.getByRole('button', {name: 'Add Project'});
  await userEvent.click(submit);
  expect(await dialog.findByText('Required')).toBeInTheDocument();
  expect(dialog.queryByRole('button', {name: 'RHEL'})).not.toBeInTheDocument();

  await userEvent.type(dialog.getByRole('textbox', {name: /^Name/}), 'New');
  await userEvent.click(dialog.getByRole('button', {name: 'Add Label'}));
  const [key, value] = dialog.getAllByRole('textbox').slice(-2);
  await userEvent.type(key!, 'project-id');
  await userEvent.type(value!, 'a');
  expect(await dialog.findByText('Restricted label name.')).toBeInTheDocument();
  await userEvent.click(submit);
  expect(requests).toEqual([]);

  await userEvent.clear(key!);
  await userEvent.type(key!, 'env');
  await userEvent.click(submit);
  await waitFor(() =>
    expect(requests).toEqual([
      {
        method: 'POST',
        path: '/api/v1/projects',
        body: {name: 'New', labels: {env: 'a'}, spec: {allowedOperatingSystems: {ubuntu: true, flatcar: true}}},
      },
    ]),
  );
});

it('keeps the stored operating systems when only the name changes', async () => {
  setup();
  const dialog = await openDialog('Edit Project');
  expect(dialog.getByRole('button', {name: 'Ubuntu'})).toHaveAttribute('aria-pressed', 'true');
  expect(dialog.getByRole('button', {name: 'Flatcar'})).toHaveAttribute('aria-pressed', 'false');
  await userEvent.type(dialog.getByRole('textbox', {name: /^Name/}), ' 2');
  await userEvent.click(dialog.getByRole('button', {name: 'Save Changes'}));
  await waitFor(() =>
    expect(requests).toEqual([
      {
        method: 'PUT',
        path: '/api/v1/projects/p1',
        body: {name: 'Shop 2', labels: STORED.labels, spec: STORED.spec},
      },
    ]),
  );
});

it('changes the operating systems of a project', async () => {
  setup();
  const dialog = await openDialog('Edit Project');
  await userEvent.click(dialog.getByRole('button', {name: 'Flatcar'}));
  await userEvent.click(dialog.getByRole('button', {name: 'Save Changes'}));
  await waitFor(() =>
    expect(requests[0]?.body).toMatchObject({spec: {allowedOperatingSystems: {ubuntu: true, flatcar: true}}}),
  );
});

it('deletes a project only after its name was typed', async () => {
  setup();
  const dialog = await openDialog('Delete Project');
  const confirm = dialog.getByRole('button', {name: 'Delete Project'});
  expect(confirm).toBeDisabled();
  await userEvent.type(dialog.getByRole('textbox'), 'Shop');
  await userEvent.click(confirm);
  await waitFor(() => expect(requests).toEqual([{method: 'DELETE', path: '/api/v1/projects/p1', body: undefined}]));
});

it('respects the restrictions of the administrator', async () => {
  setup({settings: {restrictProjectCreation: true, restrictProjectModification: true, restrictProjectDeletion: true}});
  await screen.findByRole('cell', {name: 'Owner'});
  for (const name of ['Add Project', 'Edit Project', 'Delete Project']) {
    expect(screen.getByRole('button', {name})).toBeDisabled();
  }
});

it('does not offer changes to viewers or for a project that is being deleted', async () => {
  setup({
    me: {
      ...ME,
      projects: [
        {id: 'p1', group: 'viewers'},
        {id: 'p2', group: 'owners'},
      ],
    },
    projects: [PROJECT, {id: 'p2', name: 'Old', status: 'Terminating'}],
  });
  await screen.findByRole('cell', {name: 'Viewer'});
  for (const button of screen.getAllByRole('button', {name: /^(Edit|Delete) Project$/})) {
    expect(button).toBeDisabled();
  }
  expect(screen.queryByRole('switch')).not.toBeInTheDocument();
});

it('lets administrators see all projects', async () => {
  let patch: unknown;
  server.use(
    http.patch('*/api/v1/me/settings', async ({request}) => {
      patch = await request.json();
      return HttpResponse.json(patch as JsonBodyType);
    }),
  );
  setup({me: {...ME, isAdmin: true, projects: []}});
  expect(await screen.findByText('External Project')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('switch', {name: 'Show All Projects'}));
  await waitFor(() => expect(patch).toEqual({displayAllProjectsForAdmin: true}));
});
