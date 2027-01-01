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

import {fireEvent, screen, waitFor, within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {http, HttpResponse} from 'msw';
import {expect, it} from 'vitest';
import {server} from '@/test/server';
import {openAdminPage, recordSettings} from '../test-helpers';

const settings = {
  announcements: {
    a: {message: 'Maintenance', isActive: true, createdAt: '2026-01-01T00:00:00Z', expires: '2099-01-01T10:20:30Z'},
    b: {message: 'Paused one', isActive: false, createdAt: '2026-02-01T00:00:00Z'},
    c: {message: 'Old one', isActive: true, createdAt: '2025-01-01T00:00:00Z', expires: '2025-02-01T00:00:00Z'},
  },
};
const row = async (name: RegExp): Promise<ReturnType<typeof within>> => within(await screen.findByRole('row', {name}));

it('lists the announcements with their status', async () => {
  openAdminPage('/settings/announcements', settings);
  expect((await row(/Maintenance/)).getByText('Active')).toBeInTheDocument();
  expect((await row(/Paused one/)).getByText('Paused')).toBeInTheDocument();
  expect((await row(/Old one/)).getByText('Expired')).toBeInTheDocument();
});

it('adds an announcement', async () => {
  const patches = recordSettings(settings);
  openAdminPage('/settings/announcements', settings);
  await userEvent.click(await screen.findByRole('button', {name: 'Add Announcement'}));
  const dialog = within(await screen.findByRole('dialog', {name: /Announcement$/}));
  await userEvent.click(dialog.getByRole('button', {name: 'Add Announcement'}));
  expect(await dialog.findByText('The announcement message is required')).toBeInTheDocument();

  await userEvent.type(dialog.getByRole('textbox', {name: /Message/}), 'Hello');
  fireEvent.change(dialog.getByLabelText('Expires at'), {target: {value: '2020-01-01T10:00'}});
  await userEvent.click(dialog.getByRole('button', {name: 'Add Announcement'}));
  expect(await dialog.findByText('The expiry date cannot be in the past.')).toBeInTheDocument();
  expect(patches).toEqual([]);

  fireEvent.change(dialog.getByLabelText('Expires at'), {target: {value: '2099-05-01T10:00'}});
  await userEvent.click(dialog.getByRole('button', {name: 'Add Announcement'}));
  await waitFor(() => expect(screen.queryByRole('dialog', {name: /Announcement$/})).not.toBeInTheDocument());
  const expires = new Date('2099-05-01T10:00').toISOString();
  expect(patches).toEqual([{announcements: {newAnnouncement: {message: 'Hello', isActive: true, expires}}}]);
});

it('sends only what changed, and null to remove the expiry', async () => {
  const patches = recordSettings(settings);
  openAdminPage('/settings/announcements', settings);
  await userEvent.click((await row(/Maintenance/)).getByRole('button', {name: 'Edit announcement'}));
  let dialog = within(await screen.findByRole('dialog', {name: /Announcement$/}));
  await userEvent.click(dialog.getByRole('switch', {name: 'Activate'}));
  await userEvent.click(dialog.getByRole('button', {name: 'Save Changes'}));
  await waitFor(() => expect(patches).toEqual([{announcements: {a: {isActive: false}}}]));
  await waitFor(() => expect(screen.queryByRole('dialog', {name: /Announcement$/})).not.toBeInTheDocument());

  await userEvent.click((await row(/Maintenance/)).getByRole('button', {name: 'Edit announcement'}));
  dialog = within(await screen.findByRole('dialog', {name: /Announcement$/}));
  fireEvent.change(dialog.getByLabelText('Expires at'), {target: {value: ''}});
  await userEvent.click(dialog.getByRole('button', {name: 'Save Changes'}));
  await waitFor(() => expect(patches[1]).toEqual({announcements: {a: {expires: null}}}));
});

it('deletes only the chosen announcement', async () => {
  const patches = recordSettings(settings);
  openAdminPage('/settings/announcements', settings);
  await userEvent.click((await row(/Paused one/)).getByRole('button', {name: 'Delete announcement'}));
  await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', {name: 'Delete'}));
  await waitFor(() => expect(screen.queryByText('Paused one')).not.toBeInTheDocument());
  await waitFor(() => expect(patches).toEqual([{announcements: {b: null}}]));
  expect(screen.getByText('Maintenance')).toBeInTheDocument();
});

it('keeps the dialog open when the API refuses', async () => {
  server.use(
    http.get('*/api/v1/admin/settings', () => HttpResponse.json(settings)),
    http.patch('*/api/v1/admin/settings', () => HttpResponse.json({error: {message: 'no way'}}, {status: 400})),
  );
  openAdminPage('/settings/announcements', settings);
  await userEvent.click((await row(/Paused one/)).getByRole('button', {name: 'Delete announcement'}));
  await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', {name: 'Delete'}));
  expect(await screen.findAllByText('no way')).not.toHaveLength(0);
  expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  expect(await screen.findByText('Paused one')).toBeInTheDocument();
});
