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
import {useState, type ReactNode} from 'react';
import {beforeEach, expect, it, vi} from 'vitest';
import type {Application} from '@/api/generated';
import {choose, fill} from '@/test/forms';
import {renderPart} from '@/test/render';
import {answer, record} from '@/test/requests';
import {ME, server, signedInAs} from '@/test/server';
import {API, CLUSTER, clusterAnswers} from '../test-cluster';
import {ApplicationsField} from './applications-field';
import {ClusterApplications} from './cluster-applications';

const DEFINITIONS = '/api/v2/applicationdefinitions';
const INSTALLED = `${API}/applicationinstallations`;
const KKP = {'apps.kubermatic.k8c.io/managed-by': 'kkp'};

const definition = (name: string, spec: object = {}, labels = {}) => ({
  name,
  labels,
  spec: {displayName: `The ${name}`, method: 'helm', ...spec},
});
const versions = [
  {version: '1.9.0', template: {source: {helm: {url: 'x'}}}},
  {version: '1.10.0', template: {source: {git: {remote: 'x'}}}},
];
const installed = (name: string, more: object = {}) => ({
  name,
  namespace: 'kube-system',
  creationTimestamp: '2026-01-01T00:00:00Z',
  spec: {applicationRef: {name, version: '1.9.0'}, namespace: {name, create: true}},
  status: {method: 'helm', applicationVersion: versions[0], conditions: [{type: 'Ready', status: 'True'}]},
  ...more,
});

beforeEach(() => {
  answer({
    [DEFINITIONS]: [
      definition('nginx', {default: true}),
      definition('trivy', {enforced: true, selector: {datacenters: ['ams']}}),
      definition('argo'),
      definition('cilium', {}, {'apps.kubermatic.k8c.io/type': 'cni'}),
      definition('autoscaler', {enforced: true}, KKP),
    ],
    [`${DEFINITIONS}/nginx`]: definition('nginx', {default: true, versions}),
    [`${DEFINITIONS}/argo`]: definition('argo', {
      versions,
      defaultVersion: '1.9.0',
      defaultNamespace: {name: 'argocd', create: true, labels: {a: 'b'}},
      defaultValuesBlock: 'ha: false\n',
    }),
    [`${DEFINITIONS}/autoscaler`]: definition('autoscaler', {enforced: true, versions}, KKP),
    '/api/v2/applicationsettings': {defaultNamespace: 'apps'},
  });
});

/** Opens the dialog and selects an application. */
async function openAddDialog(user: ReturnType<typeof userEvent.setup>, name: string): Promise<HTMLElement> {
  const add = screen.getByRole('button', {name: 'Add Application'});
  await waitFor(() => expect(add).toBeEnabled());
  await user.click(add);
  await user.click(within(await screen.findByRole('dialog')).getByRole('button', {name}));
  await screen.findByLabelText('values.yaml');
  return screen.getByRole('dialog');
}

it('adds an application to a cluster', async () => {
  clusterAnswers({'/applicationinstallations': [installed('nginx'), installed('autoscaler', {labels: KKP})]});
  const sent = record('post', INSTALLED);
  const user = userEvent.setup();
  renderPart(<ClusterApplications projectId="p1" cluster={CLUSTER} />);
  expect(await screen.findByRole('row', {name: /nginx Ready The nginx 1.9.0 helm nginx/})).toBeInTheDocument();
  expect(screen.getByRole('row', {name: /autoscaler System/})).toBeInTheDocument();
  await user.click(screen.getByRole('switch', {name: 'Show System Applications'}));
  expect(screen.queryByRole('row', {name: /autoscaler/})).not.toBeInTheDocument();

  const dialog = await openAddDialog(user, 'The argo');
  expect(within(dialog).getByLabelText('values.yaml')).toHaveValue('ha: false\n');
  await choose(user, dialog, /^Version/, '1.10.0');
  expect(within(dialog).getByText('Method: helm, source: git')).toBeInTheDocument();
  await fill(user, dialog, /^Name/, 'nginx');
  await fill(user, dialog, /^Application Resources Namespace/, 'nginx');
  const submit = within(dialog).getByRole('button', {name: 'Add Application'});
  await user.click(submit);
  expect(await within(dialog).findByText(/already exists/)).toBeInTheDocument();
  await fill(user, dialog, /^Name/, 'cd');
  await fill(user, dialog, /^Application Resources Namespace/, 'argocd');
  await user.click(submit);

  expect(await screen.findByText('Added the cd application to the web cluster')).toBeInTheDocument();
  expect(sent[0]?.body).toEqual({
    name: 'cd',
    namespace: 'apps',
    spec: {
      applicationRef: {name: 'argo', version: '1.10.0'},
      namespace: {name: 'argocd', create: true, labels: {a: 'b'}},
      valuesBlock: 'ha: false\n',
    },
  });
  expect(screen.queryByLabelText('values.yaml')).not.toBeInTheDocument();
});

it('edits and deletes an application of a cluster', async () => {
  const full = installed('nginx', {
    spec: {...installed('nginx').spec, reconciliationInterval: '1h', values: {a: 1}},
  });
  clusterAnswers({
    '/applicationinstallations': [installed('nginx')],
    '/applicationinstallations/kube-system/nginx': full,
  });
  const updates = record('put', `${INSTALLED}/kube-system/nginx`);
  const deletions = record('delete', `${INSTALLED}/kube-system/nginx`);
  const user = userEvent.setup();
  renderPart(<ClusterApplications projectId="p1" cluster={CLUSTER} />);
  await user.click(await screen.findByRole('button', {name: 'Edit Application'}));
  const values = await screen.findByLabelText('values.yaml');
  expect(values).toHaveValue('a: 1\n');
  const dialog = screen.getByRole('dialog');
  await fill(user, dialog, 'values.yaml', 'a: 2');
  await choose(user, dialog, /^Version/, '1.10.0');
  await user.click(within(dialog).getByRole('button', {name: 'Save Changes'}));
  expect(await screen.findByText('Updated the nginx application')).toBeInTheDocument();
  expect(updates[0]?.body).toEqual({
    ...full,
    spec: {
      applicationRef: {name: 'nginx', version: '1.10.0'},
      namespace: {name: 'nginx', create: true},
      reconciliationInterval: '1h',
      valuesBlock: 'a: 2',
    },
  });

  await user.click(screen.getByRole('button', {name: 'Delete Application'}));
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', {name: 'Delete'}));
  expect(await screen.findByText('Deleting the nginx application from the web cluster')).toBeInTheDocument();
  expect(deletions).toHaveLength(1);
});

it('protects enforced applications, and clusters of others', async () => {
  const enforced = installed('nginx', {annotations: {'apps.kubermatic.k8c.io/enforced': 'true'}});
  clusterAnswers({
    '/applicationinstallations': [enforced],
    '/applicationinstallations/kube-system/nginx': enforced,
  });
  const user = userEvent.setup();
  renderPart(<ClusterApplications projectId="p1" cluster={CLUSTER} />);
  await user.click(await screen.findByRole('button', {name: 'View Application'}));
  expect(await screen.findByLabelText('values.yaml (read only)')).toHaveAttribute('readonly');
  expect(screen.queryByRole('button', {name: 'Save Changes'})).not.toBeInTheDocument();
  await user.keyboard('{Escape}');
  expect(await screen.findByRole('button', {name: 'Delete Application'})).toBeDisabled();
});

it('shows applications to viewers only', async () => {
  server.use(signedInAs({...ME, projects: [{id: 'p1', group: 'viewers'}]}));
  clusterAnswers({'/applicationinstallations': [installed('nginx')]});
  renderPart(<ClusterApplications projectId="p1" cluster={CLUSTER} />);
  expect(await screen.findByRole('button', {name: 'Edit Application'})).toBeDisabled();
  expect(screen.getByRole('button', {name: 'Delete Application'})).toBeDisabled();
  expect(screen.getByRole('button', {name: 'Add Application'})).toBeDisabled();
});

const changed = vi.fn<(value?: Application[]) => void>();

function Wizard({initial}: {initial?: Application[]}): ReactNode {
  const [value, setValue] = useState<Application[]>();
  changed(value);
  return (
    <ApplicationsField
      projectId="p1"
      datacenter="fra"
      cluster={{name: 'new'}}
      value={value}
      onChange={setValue}
      initial={initial}
    />
  );
}

it('selects applications for a new cluster, starting with the default ones', async () => {
  const user = userEvent.setup();
  renderPart(<Wizard />);
  // Not the one for another datacenter. The system application is there, but hidden.
  expect(await screen.findByRole('row', {name: /nginx Default The nginx 1.10.0 helm from git nginx/})).toBeVisible();
  expect(changed.mock.lastCall?.[0]?.map(({name}) => name)).toEqual(['nginx', 'autoscaler']);
  expect(screen.queryByText('autoscaler')).not.toBeInTheDocument();

  await user.click(screen.getByRole('button', {name: 'Edit Application'}));
  await screen.findByLabelText('values.yaml');
  const dialog = screen.getByRole('dialog');
  await fill(user, dialog, /^Name/, 'proxy');
  await fill(user, dialog, /^Application Resources Namespace/, 'web');
  await user.click(within(dialog).getByRole('button', {name: 'Save Changes'}));
  expect(await screen.findByRole('row', {name: /proxy Default/})).toBeInTheDocument();
  expect(changed.mock.lastCall?.[0]?.[0]).toMatchObject({
    name: 'proxy',
    namespace: 'apps',
    spec: {applicationRef: {name: 'nginx', version: '1.10.0'}, namespace: {name: 'web', create: true}},
  });

  await user.click(screen.getByRole('button', {name: 'Delete Application'}));
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', {name: 'Delete'}));
  expect(await screen.findByText('No application selected to install on cluster creation.')).toBeInTheDocument();
  expect(changed.mock.lastCall?.[0]?.map(({name}) => name)).toEqual(['autoscaler']);

  const added = await openAddDialog(user, 'The argo');
  await user.click(within(added).getByRole('button', {name: 'Add Application'}));
  expect(await screen.findByRole('row', {name: /argo The argo 1.9.0 helm argocd/})).toBeInTheDocument();
});

it('keeps the applications of a template', async () => {
  const own = {...installed('nginx'), annotations: {own: 'yes'}, status: undefined};
  renderPart(<Wizard initial={[own]} />);
  expect(await screen.findByRole('row', {name: /nginx/})).toBeInTheDocument();
  const [first, second, ...rest] = changed.mock.lastCall?.[0] ?? [];
  expect(first).toMatchObject({name: 'nginx', annotations: {own: 'yes'}, creationTimestamp: undefined});
  expect(second?.name).toBe('autoscaler');
  expect(rest).toEqual([]);
});
