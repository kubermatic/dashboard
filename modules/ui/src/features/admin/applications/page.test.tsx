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
import {beforeEach, expect, it} from 'vitest';
import type {ApplicationDefinitionListItem} from '@/api/generated';
import {applyMergePatch} from '@/lib/merge-patch';
import {server} from '@/test/server';
import {openAdminPage} from '../test-helpers';

let apps: ApplicationDefinitionListItem[];
let bodies: unknown[];

beforeEach(() => {
  bodies = [];
  apps = [
    {name: 'nginx', spec: {selector: {datacenters: ['ber']}}},
    {name: 'falco', spec: {enforced: true}},
    {name: 'cilium', labels: {'apps.kubermatic.k8c.io/managed-by': 'kkp'}, spec: {}},
  ];
  server.use(
    http.get('*/api/v1/dc', () => HttpResponse.json([{metadata: {name: 'fra'}}, {metadata: {name: 'ber'}}])),
    http.get('*/api/v2/applicationdefinitions', () => HttpResponse.json(apps)),
    http.patch('*/api/v2/applicationdefinitions/:name', async ({request, params}) => {
      const body = (await request.json()) as object;
      bodies.push([params.name, body]);
      apps = apps.map(app =>
        app.name === params.name ? (applyMergePatch(app, body) as ApplicationDefinitionListItem) : app,
      );
      return HttpResponse.json(apps.find(({name}) => name === params.name));
    }),
  );
});

it('changes defaults, enforcement and datacenters', async () => {
  openAdminPage('/settings/applications');
  await userEvent.click(await screen.findByRole('switch', {name: 'Default nginx'}));
  expect(screen.getByRole('switch', {name: 'Default nginx'})).toBeChecked();
  await userEvent.click(screen.getByRole('switch', {name: 'Enforce falco'}));
  await userEvent.click(screen.getByRole('combobox', {name: 'Datacenters of nginx'}));
  await userEvent.click(await screen.findByRole('option', {name: 'fra'}));
  await waitFor(() =>
    expect(bodies).toEqual([
      ['nginx', {spec: {default: true}}],
      ['falco', {spec: {enforced: false}}],
      ['nginx', {spec: {selector: {datacenters: ['ber', 'fra']}}}],
    ]),
  );
  expect(await screen.findAllByText('Updated the nginx application')).not.toHaveLength(0);
});

it('hides system applications, and the default of enforced ones cannot change', async () => {
  openAdminPage('/settings/applications');
  expect(await screen.findByRole('switch', {name: 'Default falco'})).toHaveAttribute('aria-disabled', 'true');
  expect(screen.queryByText('cilium')).not.toBeInTheDocument();
});

it('takes a change back when the API refuses it', async () => {
  server.use(
    http.patch('*/api/v2/applicationdefinitions/:name', () =>
      HttpResponse.json({error: {message: 'no way'}}, {status: 400}),
    ),
  );
  openAdminPage('/settings/applications');
  await userEvent.click(await screen.findByRole('switch', {name: 'Default nginx'}));
  expect(await screen.findAllByText('no way')).not.toHaveLength(0);
  await waitFor(() => expect(screen.getByRole('switch', {name: 'Default nginx'})).not.toBeChecked());
});
