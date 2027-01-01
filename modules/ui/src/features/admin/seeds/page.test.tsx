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
import {answer} from '@/test/requests';
import {server} from '@/test/server';
import {openAdminPage} from '../test-helpers';

beforeEach(() => {
  answer({
    '/api/v1/seed': ['europe', 'broken'],
    '/api/v2/seeds/europe/overview': {
      name: 'europe',
      location: 'Hamburg',
      phase: 'Healthy',
      created: '2020-01-01T00:00:00Z',
      providers: {aws: {'aws-1': 2, 'aws-2': 1}, anexia: {ax: 4}},
    },
  });
  server.use(http.get('*/api/v2/seeds/broken/overview', () => new HttpResponse(null, {status: 404})));
});

it('lists the seeds that answer, and opens one', async () => {
  const user = userEvent.setup();
  const router = openAdminPage('/settings/seeds');
  const row = await screen.findByRole('row', {name: /europe\s*AWS\s*Anexia 3 7 Hamburg/});
  expect(screen.queryByText('broken')).not.toBeInTheDocument();
  await user.click(row);
  await waitFor(() => expect(router.state.location.pathname).toBe('/settings/seeds/europe'));
});

it('shows the datacenters of a seed by provider', async () => {
  const user = userEvent.setup();
  openAdminPage('/settings/seeds/europe');
  expect(await screen.findByText(/Anexia has been deprecated/)).toBeInTheDocument();
  const table = screen.getByRole('table', {name: 'Providers'});
  expect(within(table).queryByText('aws-2')).not.toBeInTheDocument();
  await user.click(within(table).getByRole('button', {name: 'Datacenters of AWS'}));
  expect(within(table).getByRole('row', {name: 'aws-2 1'})).toBeInTheDocument();
});
