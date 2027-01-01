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
import {expect, it} from 'vitest';
import {openAdminPage} from '@/features/admin/test-helpers';
import {answer} from '@/test/requests';

const PRESETS = {
  '/api/v2/presets': {items: []},
  '/api/v2/providers/presets': [],
  '/api/v1/dc': [{metadata: {name: 'dc'}, spec: {seed: 's', provider: 'hetzner', hetzner: {}}}],
} as Parameters<typeof answer>[0];

it('returns to the previous tab', async () => {
  answer({'/api/v2/constrainttemplates': [], '/api/v2/constraints': []});
  const router = openAdminPage('/settings/opa');
  await userEvent.click(await screen.findByRole('tab', {name: 'Default Constraints'}));
  await waitFor(() => expect(router.state.location.search).toBe('?tab=constraints'));
  expect(screen.getByRole('tab', {name: 'Default Constraints'})).toHaveAttribute('aria-selected', 'true');

  await act(() => router.navigate(-1));
  await waitFor(() =>
    expect(screen.getByRole('tab', {name: 'Constraint Templates'})).toHaveAttribute('aria-selected', 'true'),
  );
  expect(router.state.location.pathname).toBe('/settings/opa');
});

it('opens the first tab when the one in the address does not exist', async () => {
  answer({'/api/v2/constrainttemplates': [], '/api/v2/constraints': []});
  openAdminPage('/settings/opa?tab=other');
  expect(await screen.findByRole('tab', {name: 'Constraint Templates'})).toHaveAttribute('aria-selected', 'true');
});

it('goes back in the dialog for a preset, then closes it, then leaves the page', async () => {
  answer(PRESETS);
  const user = userEvent.setup();
  const router = openAdminPage('/account');
  await screen.findByRole('heading', {name: 'User Settings'});
  await act(() => router.navigate('/settings/presets'));
  await user.click(await screen.findByRole('button', {name: 'Create Preset'}));
  const dialog = await screen.findByRole('dialog');
  await user.type(within(dialog).getByRole('textbox', {name: /^Preset Name/}), 'team');
  await user.click(within(dialog).getByRole('button', {name: 'Next'}));
  await waitFor(() => expect(within(dialog).queryByRole('textbox', {name: /^Preset Name/})).not.toBeInTheDocument());

  await act(() => router.navigate(-1));
  expect(await within(dialog).findByRole('textbox', {name: /^Preset Name/})).toHaveValue('team');
  await act(() => router.navigate(-1));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(router.state.location.pathname).toBe('/settings/presets');
  await act(() => router.navigate(-1));
  await waitFor(() => expect(router.state.location.pathname).toBe('/account'));
});
