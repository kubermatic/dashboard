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
import {expect, it} from 'vitest';
import {server} from '@/test/server';
import {openAdminPage} from '../test-helpers';

it('lists the users that have logged in', async () => {
  server.use(
    http.get('*/api/v2/users', () =>
      HttpResponse.json([
        {id: '1', name: 'Kim', email: 'kim@example.com', isAdmin: true, lastSeen: '2026-01-01T00:00:00Z'},
        {id: '2', name: 'Alex', email: 'alex@example.com'},
        {id: '3', name: '', email: 'invited@example.com'},
      ]),
    ),
  );
  openAdminPage('/settings/accounts');
  expect(await screen.findByRole('row', {name: /Kim Administrator kim@example.com/})).toBeInTheDocument();
  expect(screen.getByRole('row', {name: /Alex User alex@example.com Never/})).toBeInTheDocument();
  expect(screen.queryByText('invited@example.com')).not.toBeInTheDocument();

  await userEvent.type(screen.getByPlaceholderText('Search accounts'), 'alex');
  await waitFor(() => expect(screen.queryByRole('cell', {name: 'Kim'})).not.toBeInTheDocument());
  expect(screen.getByRole('cell', {name: 'Alex'})).toBeInTheDocument();
});
