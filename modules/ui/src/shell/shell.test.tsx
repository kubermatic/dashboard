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
import {act} from 'react';
import {http, HttpResponse} from 'msw';
import {expect, it} from 'vitest';
import {activeAnnouncements} from '@/data/announcements';
import {linkIcon} from '@/lib/custom-links';
import {notify} from '@/lib/notify';
import {openPage} from '@/test/render';
import {ME, server, signedInAs} from '@/test/server';

const ANNOUNCEMENTS = {
  a: {message: 'Old news', isActive: true, createdAt: '2026-01-01T00:00:00Z'},
  b: {message: 'Maintenance on Sunday', isActive: true, createdAt: '2026-02-01T00:00:00Z'},
};

it('leaves out inactive and expired announcements', () => {
  const all = {...ANNOUNCEMENTS, c: {isActive: false}, d: {isActive: true, expires: '2026-01-01T00:00:00Z'}};
  expect(activeAnnouncements(all, ['a']).map(({id, read}) => [id, read])).toEqual([
    ['b', false],
    ['a', true],
  ]);
});

it('shows the newest unread announcement and remembers which ones were read', async () => {
  const bodies: unknown[] = [];
  server.use(
    signedInAs({...ME, readAnnouncements: ['a']}),
    http.patch('*/api/v1/me/readannouncements', async ({request}) => {
      const body = (await request.json()) as string[];
      bodies.push(body);
      return HttpResponse.json(body);
    }),
  );
  openPage('/projects', {settings: {announcements: ANNOUNCEMENTS}});
  expect(await screen.findByText('Maintenance on Sunday')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', {name: 'Mark announcement as read'}));
  await waitFor(() => expect(screen.queryByText('Maintenance on Sunday')).not.toBeInTheDocument());
  expect(bodies).toEqual([['a', 'b']]);
});

it('offers the release notes of the installed version and the links of the administrators', async () => {
  openPage('/projects', {
    settings: {customLinks: [{label: 'Runbook', url: 'https://wiki.example.com', location: 'panel'}]},
    version: {humanReadable: 'v2.31.1', semver: {major: 2, minor: 31, raw: '2.31.1'}},
  });
  await userEvent.click(await screen.findByRole('button', {name: 'Help and support, there is news'}));
  expect(await screen.findByRole('menuitem', {name: /What's New/})).toHaveAttribute(
    'href',
    'https://docs.kubermatic.com/kubermatic/v2.31/release-notes/#2311',
  );
  expect(screen.getByRole('menuitem', {name: 'Runbook'})).toHaveAttribute('href', 'https://wiki.example.com');
});

it('keeps the notifications until they are cleared', async () => {
  openPage('/projects');
  await screen.findByRole('button', {name: 'Notifications'});
  act(() => {
    notify.success('Saved');
    notify.error('No connection');
  });
  await userEvent.click(await screen.findByRole('button', {name: 'Notifications, 2 new'}));
  const panel = within(await screen.findByRole('dialog', {name: '2 Notifications'}));
  expect(panel.getAllByRole('listitem')[0]).toHaveTextContent('No connection');
  await userEvent.click(panel.getByRole('button', {name: 'Clear'}));
  expect(panel.getByText('There are no notifications')).toBeInTheDocument();
});

it('names the page in the browser tab', async () => {
  openPage('/projects/p1/members', {config: {branding: {postfix_page_title: 'ACME'}}});
  await waitFor(() => expect(document.title).toBe("Members in Project 'Shop' | ACME"));
});

it('finds an icon for a link', () => {
  expect(linkIcon({url: 'https://github.com/x'})).toBe('/assets/images/icons/custom/github.svg');
  expect(linkIcon({url: 'https://github.com/x', icon: '/own.svg'})).toBe('/own.svg');
  expect(linkIcon({label: 'Other'})).toBe('/assets/images/icons/custom/default.svg');
});

it('shows the terms of service without a login', async () => {
  openPage('/terms-of-service');
  expect(await screen.findByRole('heading', {name: 'Terms of Use'})).toBeInTheDocument();
});

it('shows a page only when it is known what the user may do', async () => {
  let respond = (): void => undefined;
  const loaded = new Promise<void>(resolve => (respond = resolve));
  server.use(
    http.get('*/api/v1/me', async () => {
      await loaded;
      return HttpResponse.json(ME);
    }),
  );
  openPage('/projects/p1/sshkeys');
  await screen.findByRole('button', {name: /^Help/});
  await new Promise(resolve => setTimeout(resolve, 300));
  expect(screen.queryByRole('button', {name: 'Add SSH Key'})).not.toBeInTheDocument();

  respond();
  expect(await screen.findByRole('button', {name: 'Add SSH Key'})).toBeEnabled();
});
