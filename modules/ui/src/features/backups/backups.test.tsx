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
import userEvent, {type UserEvent} from '@testing-library/user-event';
import {http, HttpResponse} from 'msw';
import {beforeEach, expect, it} from 'vitest';
import type {EtcdBackupConfig} from '@/api/generated';
import {ME, server, signedInAs} from '@/test/server';
import {openPage} from '@/test/render';

const settings = {enableEtcdBackup: true};
const CONFIG = '*/api/v2/projects/p1/clusters/:cluster/etcdbackupconfigs';
let backups: Record<string, EtcdBackupConfig[]>;
let sent: {url: string; body?: unknown}[];

beforeEach(() => {
  sent = [];
  const record = async ({request}: {request: Request}): Promise<Response> => {
    const text = await request.text();
    const url = `${request.method} ${new URL(request.url).pathname.replace('/api/v2/projects/p1/', '')}`;
    sent.push({url, ...(text && {body: JSON.parse(text) as unknown})});
    return HttpResponse.json({});
  };
  backups = {
    automatic: [
      {
        id: 'b1',
        name: 'nightly',
        spec: {clusterId: 'c1', destination: 'minio', schedule: '0 1 * * *'},
        status: {
          conditions: [{type: 'SchedulingActive', status: 'True'}],
          lastBackups: [
            {backupName: 'nightly-1', backupPhase: 'Completed', backupMessage: 'all good'},
            {backupName: 'nightly-2', backupPhase: 'Running'},
          ],
        },
      },
      {id: 'b2', name: 'old', spec: {clusterId: 'gone'}, deletionTimestamp: '2026-01-01T00:00:00Z'},
    ],
    snapshot: [{id: 's1', name: 'before-upgrade', spec: {clusterId: 'c1', destination: 'minio'}, status: {}}],
  };
  server.use(
    http.get('*/api/v2/projects/p1/clusters', () =>
      HttpResponse.json({
        clusters: [
          {id: 'c1', name: 'live', spec: {cloud: {dc: 'fra'}}},
          {id: 'c2', name: 'empty', spec: {cloud: {dc: 'fra'}}},
        ],
      }),
    ),
    http.get('*/api/v1/dc', () => HttpResponse.json([{metadata: {name: 'fra'}, spec: {seed: 'europe'}}])),
    http.get('*/api/v2/projects/p1/clusters/:cluster/backupdestinations', ({params}) =>
      HttpResponse.json(params.cluster === 'c1' ? ['minio', 's3'] : []),
    ),
    http.get('*/api/v2/projects/p1/etcdbackupconfigs', ({request}) =>
      HttpResponse.json(backups[new URL(request.url).searchParams.get('type') ?? '']),
    ),
    http.get('*/api/v2/projects/p1/etcdrestores', () =>
      HttpResponse.json([
        {
          name: 'restore-1',
          spec: {clusterId: 'c1', backupName: 'nightly-1', destination: 'minio'},
          status: {phase: 'Completed'},
        },
      ]),
    ),
    http.post(CONFIG, record),
    http.delete(`${CONFIG}/:id`, record),
    http.post('*/api/v2/projects/p1/clusters/:cluster/etcdrestores', record),
    http.delete('*/api/v2/projects/p1/clusters/:cluster/etcdrestores/:name', record),
  );
});

const viewer = {...ME, projects: [{id: 'p1', group: 'viewers'}]};
const row = async (name: string): Promise<HTMLElement> => (await screen.findByText(name)).closest('tr')!;

async function openDialog(user: UserEvent, label: string): Promise<HTMLElement> {
  const button = await screen.findByRole('button', {name: label});
  await waitFor(() => expect(button).toBeEnabled());
  await user.click(button);
  return screen.findByRole('dialog');
}

async function choose(user: UserEvent, dialog: HTMLElement, field: RegExp, option: string): Promise<void> {
  await user.click(await within(dialog).findByRole('combobox', {name: field}));
  await user.click(await screen.findByRole('option', {name: option}));
}

it('lists automatic backups', async () => {
  const router = openPage('/projects/p1/backups', {settings});
  const nightly = await row('nightly');
  await waitFor(() => expect(nightly).toHaveTextContent('nightlyRunninglivec1minio0 1 * * *Default'));
  const old = await row('old');
  expect(old).toHaveTextContent('oldDeleting–goneImmediate–');
  expect(within(old).queryByRole('button', {name: 'Delete Automatic Backup'})).not.toBeInTheDocument();
  await userEvent.click(nightly);
  await waitFor(() => expect(router.state.location.pathname).toBe('/projects/p1/backups/b1'));
});

it.each(['backups', 'snapshots', 'restores'])('shows no %s until the settings allow it', async page => {
  const requests: string[] = [];
  server.use(
    http.get('*/api/v2/projects/p1/:list', ({params}) => {
      requests.push(String(params.list));
    }),
  );
  const router = openPage(`/projects/p1/${page}`);
  await waitFor(() => expect(router.state.initialized).toBe(true));
  await waitFor(() => expect(document.title).toContain('Shop'));
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
  expect(requests).not.toContain('etcdbackupconfigs');
  expect(requests).not.toContain('etcdrestores');
});

it.each([
  ['Weekly', {schedule: '00 22 * * 1', keep: 4}],
  ['Monthly', {schedule: '00 22 1 * *', keep: 3}],
  [undefined, {schedule: '00 22 * * *', keep: 7}],
])('adds an automatic backup: %s', async (interval, schedule) => {
  const user = userEvent.setup();
  openPage('/projects/p1/backups', {settings});
  const dialog = await openDialog(user, 'Add Automatic Backup');
  await user.type(within(dialog).getByLabelText(/^Name/), 'new');
  await choose(user, dialog, /^Cluster/, 'live');
  await choose(user, dialog, /^Destination/, 's3');
  expect(dialog).toHaveTextContent('Seedeurope');
  if (interval) {
    await user.click(within(dialog).getByRole('radio', {name: new RegExp(`^${interval}`)}));
  }
  await user.click(within(dialog).getByRole('button', {name: 'Add Automatic Backup'}));

  expect(await screen.findByText('Created the new automatic backup')).toBeInTheDocument();
  expect(sent).toEqual([
    {
      url: 'POST clusters/c1/etcdbackupconfigs',
      body: {name: 'new', spec: {clusterId: 'c1', destination: 's3', ...schedule}},
    },
  ]);
});

it('validates an automatic backup with a custom interval', async () => {
  const user = userEvent.setup();
  openPage('/projects/p1/backups', {settings});
  const dialog = await openDialog(user, 'Add Automatic Backup');
  const submit = within(dialog).getByRole('button', {name: 'Add Automatic Backup'});
  await user.click(submit);
  expect(await within(dialog).findAllByText('Required')).toHaveLength(2);

  await user.type(within(dialog).getByLabelText(/^Name/), 'new;');
  expect(await within(dialog).findByText(/Name cannot contain special characters/)).toBeInTheDocument();
  await user.type(within(dialog).getByLabelText(/^Name/), '{Backspace}');
  await choose(user, dialog, /^Cluster/, 'live');
  await choose(user, dialog, /^Destination/, 'minio');
  await user.click(within(dialog).getByRole('radio', {name: /^Custom/}));
  const cron = within(dialog).getByLabelText(/^Cron Expression/);
  const keep = within(dialog).getByRole('textbox', {name: /Number of Backups to Save/});
  await user.type(cron, 'every day');
  await user.clear(keep);
  await user.type(keep, '0');
  await user.click(submit);
  expect(await within(dialog).findByText(/Must match the criteria/)).toBeInTheDocument();
  expect(await within(dialog).findByText('Minimum is 1.')).toBeInTheDocument();
  expect(sent).toEqual([]);

  await user.clear(cron);
  await user.type(cron, '@daily');
  await user.clear(keep);
  await user.type(keep, '12');
  await user.click(submit);
  await waitFor(() =>
    expect(sent[0]?.body).toEqual({
      name: 'new',
      spec: {clusterId: 'c1', destination: 'minio', schedule: '@daily', keep: 12},
    }),
  );
});

it('adds a snapshot, and forgets the destination of another cluster', async () => {
  const user = userEvent.setup();
  openPage('/projects/p1/snapshots', {settings});
  const dialog = await openDialog(user, 'Add Snapshot');
  const submit = within(dialog).getByRole('button', {name: 'Add Snapshot'});
  // Other than for automatic backups, only an empty name is refused.
  await user.type(within(dialog).getByLabelText(/^Name/), 'new;');
  await choose(user, dialog, /^Cluster/, 'live');
  await choose(user, dialog, /^Destination/, 'minio');
  await choose(user, dialog, /^Cluster/, 'empty');
  expect(await within(dialog).findByText(/Contact your Administrator/)).toBeInTheDocument();
  await user.click(submit);
  expect(await within(dialog).findByText('Required')).toBeInTheDocument();
  expect(sent).toEqual([]);

  await choose(user, dialog, /^Cluster/, 'live');
  await choose(user, dialog, /^Destination/, 'minio');
  await user.click(submit);
  expect(await screen.findByText('Created the new; snapshot')).toBeInTheDocument();
  expect(sent).toEqual([
    {
      url: 'POST clusters/c1/etcdbackupconfigs',
      body: {name: 'new;', spec: {clusterId: 'c1', destination: 'minio'}},
    },
  ]);
});

it.each([
  ['backups', 'b1', 'Delete Automatic Backup', 'Delete', 'Deleting the nightly automatic backup'],
  ['backups/b1', 'b1', 'Delete Automatic Backup', 'Delete', 'Deleting the nightly automatic backup'],
  ['snapshots', 's1', 'Delete Snapshot', 'Delete Snapshot', 'Deleting the before-upgrade snapshot'],
  ['snapshots/s1', 's1', 'Delete Snapshot', 'Delete Snapshot', 'Deleting the before-upgrade snapshot'],
])('deletes on the page %s', async (page, id, label, confirm, message) => {
  const user = userEvent.setup();
  const router = openPage(`/projects/p1/${page}`, {settings});
  const button = await screen.findByRole('button', {name: label});
  await waitFor(() => expect(button).toBeEnabled());
  await user.click(button);
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', {name: confirm}));
  expect(await screen.findByText(message)).toBeInTheDocument();
  expect(sent).toEqual([{url: `DELETE clusters/c1/etcdbackupconfigs/${id}`}]);
  await waitFor(() => expect(router.state.location.pathname).toBe(`/projects/p1/${page.split('/')[0]}`));
});

it('restores a completed backup', async () => {
  const user = userEvent.setup();
  openPage('/projects/p1/backups/b1', {settings});
  expect(await screen.findByRole('heading', {name: 'nightly'})).toBeInTheDocument();
  const restore = async (name: string): Promise<HTMLElement> =>
    within(await row(name)).getByRole('button', {name: 'Restore Cluster from Snapshot'});
  await waitFor(async () => expect(await restore('nightly-1')).toBeEnabled());
  expect(await restore('nightly-2')).toBeDisabled();

  await user.click(await restore('nightly-1'));
  const dialog = await screen.findByRole('alertdialog');
  expect(dialog).toHaveTextContent('irreversibly overwrites your current cluster machines state');
  await user.click(within(dialog).getByRole('button', {name: 'Restore Cluster'}));
  expect(await screen.findByText('Started restore process from the nightly-1 backup')).toBeInTheDocument();
  expect(sent).toEqual([
    {
      url: 'POST clusters/c1/etcdrestores',
      body: {spec: {backupName: 'nightly-1', clusterId: 'c1', destination: 'minio'}},
    },
  ]);
});

it('tells when a backup does not exist', async () => {
  openPage('/projects/p1/snapshots/b1', {settings});
  expect(await screen.findByText('Backup not found')).toBeInTheDocument();
  expect(screen.getByRole('link', {name: 'Back to Snapshots'})).toHaveAttribute('href', '/projects/p1/snapshots');
});

it('lists and deletes restores', async () => {
  const user = userEvent.setup();
  openPage('/projects/p1/restores', {settings});
  const restore = await row('restore-1');
  await waitFor(() => expect(restore).toHaveTextContent('restore-1Completedlivec1nightly-1minio'));
  const button = within(restore).getByRole('button', {name: 'Delete Restore Object'});
  await waitFor(() => expect(button).toBeEnabled());
  await user.click(button);
  const dialog = await screen.findByRole('alertdialog');
  expect(dialog).toHaveTextContent('Delete restore-1 restore object permanently?');
  await user.click(within(dialog).getByRole('button', {name: 'Delete'}));
  expect(await screen.findByText('Deleting the restore-1 restore object')).toBeInTheDocument();
  expect(sent).toEqual([{url: 'DELETE clusters/c1/etcdrestores/restore-1'}]);
});

it.each([
  ['backups', ['Add Automatic Backup', 'Delete Automatic Backup']],
  ['snapshots', ['Add Snapshot', 'Delete Snapshot']],
  ['restores', ['Delete Restore Object']],
  ['snapshots/s1', ['Delete Snapshot']],
])('disables changes for viewers: %s', async (page, labels) => {
  server.use(signedInAs(viewer));
  openPage(`/projects/p1/${page}`, {settings});
  for (const label of labels) {
    expect(await screen.findByRole('button', {name: label})).toBeDisabled();
  }
});
