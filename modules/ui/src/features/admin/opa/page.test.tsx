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
import {beforeEach, expect, it} from 'vitest';
import {choose, fill} from '@/test/forms';
import {answer, record} from '@/test/requests';
import {openAdminPage} from '../test-helpers';

const TEMPLATE = {
  name: 'requiredlabels',
  spec: {crd: {spec: {names: {kind: 'RequiredLabels', shortNames: ['rl']}}}, targets: [{target: 'gatekeeper'}]},
};
const CONSTRAINT = {
  name: 'labels',
  spec: {
    constraintType: 'RequiredLabels',
    match: {kinds: [{kinds: ['Pod', 'Namespace'], apiGroups: ['']}], namespaces: ['default']},
    selector: {providers: ['aws', 'gcp', 'azure', 'hetzner'], labelSelector: {}},
  },
};

beforeEach(() => answer({'/api/v2/constrainttemplates': [TEMPLATE], '/api/v2/constraints': [CONSTRAINT]}));

it('adds a constraint template, with the name from its kind', async () => {
  const sent = record('post', '/api/v2/constrainttemplates', {name: 'nohost'});
  const user = userEvent.setup();
  openAdminPage('/settings/opa');
  await user.click(await screen.findByRole('button', {name: 'Add Constraint Template'}));
  const dialog = await screen.findByRole('dialog', {name: /^Add Constraint Template$/i});
  const submit = within(dialog).getByRole('button', {name: 'Add Constraint Template'});
  await user.click(submit);
  expect(await within(dialog).findByText('Required')).toBeInTheDocument();
  await fill(user, dialog, /^Spec/, 'crd: {spec: {names: {kind: NoHost}}}');
  await user.click(submit);
  expect(await screen.findByText('Created the nohost constraint template')).toBeInTheDocument();
  expect(sent[0]?.body).toEqual({name: 'nohost', spec: {crd: {spec: {names: {kind: 'NoHost'}}}}});
});

it('edits and deletes a constraint template', async () => {
  const patched = record('patch', '/api/v2/constrainttemplates/requiredlabels', TEMPLATE);
  const deleted = record('delete', '/api/v2/constrainttemplates/requiredlabels');
  const user = userEvent.setup();
  openAdminPage('/settings/opa');
  await user.click(await screen.findByRole('button', {name: 'Edit constraint template'}));
  const dialog = await screen.findByRole('dialog', {name: /^Edit constraint template$/i});
  await fill(user, dialog, /^Spec/, 'crd: {spec: {names: {kind: RequiredLabels}}}');
  await user.click(within(dialog).getByRole('button', {name: 'Save Changes'}));
  await waitFor(() => expect(patched).toHaveLength(1));
  expect(patched[0]?.body).toEqual({
    name: 'requiredlabels',
    spec: {crd: {spec: {names: {kind: 'RequiredLabels', shortNames: null}}}, targets: null},
  });

  await waitFor(() => expect(dialog).not.toBeInTheDocument());
  await user.click(screen.getByRole('button', {name: 'Delete constraint template'}));
  const confirm = await screen.findByRole('alertdialog');
  expect(within(confirm).getByText(/all constraints related to it/)).toBeInTheDocument();
  await user.click(within(confirm).getByRole('button', {name: 'Delete'}));
  expect(await screen.findByText('Deleting the requiredlabels constraint template')).toBeInTheDocument();
  expect(deleted).toHaveLength(1);
});

it('lists default constraints, and turns one off', async () => {
  const sent = record('patch', '/api/v2/constraints/labels', CONSTRAINT);
  const user = userEvent.setup();
  openAdminPage('/settings/opa');
  await user.click(await screen.findByRole('tab', {name: 'Default Constraints'}));
  const row = await screen.findByRole('row', {name: /labels RequiredLabels Pod, Namespace AWS/});
  await user.click(within(row).getByRole('button', {name: '+1 more'}));
  expect(within(row).getByRole('img', {name: 'Hetzner'})).toBeInTheDocument();
  await user.click(within(row).getByRole('button', {name: /^Turn off/}));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]?.body).toEqual({...CONSTRAINT, spec: {...CONSTRAINT.spec, disabled: true}});
});

it('adds, edits and deletes a default constraint', async () => {
  const created = record('post', '/api/v2/constraints', {name: 'new'});
  const patched = record('patch', '/api/v2/constraints/labels', CONSTRAINT);
  const deleted = record('delete', '/api/v2/constraints/labels');
  const user = userEvent.setup();
  openAdminPage('/settings/opa');
  await user.click(await screen.findByRole('tab', {name: 'Default Constraints'}));
  await user.click(await screen.findByRole('button', {name: 'Add Default Constraint'}));
  let dialog = await screen.findByRole('dialog', {name: /^Add Default Constraint$/i});
  await fill(user, dialog, /^Constraint Name/, 'a|b');
  expect(await within(dialog).findByText(/cannot contain special characters/)).toBeInTheDocument();
  await fill(user, dialog, /^Constraint Name/, 'new');
  await choose(user, dialog, /^Constraint Template/, 'requiredlabels');
  await fill(user, dialog, /^Spec/, 'match: {namespaces: [default]}');
  await user.click(within(dialog).getByRole('button', {name: 'Add Default Constraint'}));
  await waitFor(() => expect(created).toHaveLength(1));
  expect(created[0]?.body).toEqual({
    name: 'new',
    spec: {constraintType: 'RequiredLabels', match: {namespaces: ['default']}},
  });

  await waitFor(() => expect(dialog).not.toBeInTheDocument());
  await user.click(screen.getByRole('button', {name: 'Edit default constraint'}));
  dialog = await screen.findByRole('dialog', {name: /^Edit default constraint$/i});
  await fill(user, dialog, /^Spec/, 'match: {namespaces: [kube-system]}');
  await user.click(within(dialog).getByRole('button', {name: 'Save Changes'}));
  await waitFor(() => expect(patched).toHaveLength(1));
  expect(patched[0]?.body).toEqual({
    name: 'labels',
    spec: {constraintType: 'RequiredLabels', match: {kinds: null, namespaces: ['kube-system']}, selector: null},
  });

  await waitFor(() => expect(dialog).not.toBeInTheDocument());
  await user.click(screen.getByRole('button', {name: 'Delete default constraint'}));
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', {name: 'Delete'}));
  expect(await screen.findByText('Deleting the labels default constraint')).toBeInTheDocument();
  expect(deleted).toHaveLength(1);
});
