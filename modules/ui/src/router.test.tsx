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

import {screen, waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {http, HttpResponse} from 'msw';
import {afterEach, expect, it, vi} from 'vitest';
import {openPage} from '@/test/render';
import {server} from '@/test/server';

afterEach(() => {
  document.cookie = 'token=; path=/; max-age=0';
});

it('opens a project from the list', async () => {
  const router = openPage('/projects');
  await userEvent.click(await screen.findByRole('cell', {name: 'Shop'}));
  expect(await screen.findByRole('heading', {name: 'Shop'})).toBeInTheDocument();
  expect(router.state.location.pathname).toBe('/projects/p1/overview');
});

it('shows a message for an unknown address', async () => {
  openPage('/nonsense');
  expect(await screen.findByText('Page not found')).toBeInTheDocument();
});

it('shows the name of the current project in the selector', async () => {
  server.use(http.get('*/api/v1/projects/p1/users', () => HttpResponse.json([])));
  openPage('/projects/p1/members');
  await waitFor(() => expect(screen.getByRole('combobox', {name: 'Project'})).toHaveValue('Shop'));
});

it('keeps the navigation when a page fails', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.doMock('@/features/members/page', () => {
    throw new Error('Failed to fetch dynamically imported module');
  });
  openPage('/projects/p1/members');
  expect(await screen.findByText('This page could not be loaded')).toBeInTheDocument();
  expect(screen.getByRole('link', {name: 'Back to projects'})).toBeInTheDocument();
  vi.doUnmock('@/features/members/page');
});

it('redirects the old address of a snapshot', async () => {
  const router = openPage('/projects/p1/backups/snapshots/s1');
  await waitFor(() => expect(router.state.location.pathname).toBe('/projects/p1/snapshots/s1'));
});
