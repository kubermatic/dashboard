//                Kubermatic Enterprise Read-Only License
//                       Version 1.0 ("KERO-1.0”)
//                   Copyright © 2026 Kubermatic GmbH
//
// 1. You may only view, read and display for studying purposes the source
//    code of the software licensed under this license, and, to the extent
//    explicitly provided under this license, the binary code.
// 2. Any use of the software which exceeds the foregoing right, including,
//    without limitation, its execution, compilation, copying, modification
//    and distribution, is expressly prohibited.
// 3. THE SOFTWARE IS PROVIDED “AS IS”, WITHOUT WARRANTY OF ANY KIND,
//    EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
//    MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
//    IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY
//    CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT,
//    TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE
//    SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
//
// END OF TERMS AND CONDITIONS

import {fireEvent, render, screen, waitFor, within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {http, HttpResponse} from 'msw';
import {beforeEach, expect, it} from 'vitest';
import type {Cluster, PolicyBinding, PolicyTemplate} from '@/api/generated';
import {createQueryClient} from '@/api/query';
import {AppProviders} from '@/app';
import {openPage} from '@/test/render';
import {ME, server, signedInAs} from '@/test/server';
import {ClusterKyvernoPolicies} from './cluster-policies';

const template = (name: string, spec: PolicyTemplate['spec'] = {}): PolicyTemplate => ({
  name,
  spec: {title: name, description: 'Text', visibility: 'Project', projectID: 'p1', policySpec: {rules: []}, ...spec},
});
const GLOBAL = template('global', {
  visibility: 'Global',
  projectID: '',
  category: 'Security',
  target: {projectSelector: {matchLabels: {a: 'b'}}, clusterSelector: {matchLabels: {env: 'prod', old: ''}}},
});
const OWN = template('own', {enforced: true});
const HEALTHY = Object.fromEntries(
  [
    'apiserver',
    'controller',
    'etcd',
    'scheduler',
    'cloudProviderInfrastructure',
    'userClusterControllerManager',
    'machineController',
    'kyverno',
  ].map(name => [name, 'HealthStatusUp']),
);
const BINDINGS = '*/api/v2/projects/p1/clusters/c1/policybindings';

let writes: [string, unknown][];
let listed: string[];

const record = async ({request}: {request: Request}): Promise<Response> => {
  const {pathname, search} = new URL(request.url);
  const text = await request.text();
  const body = text ? (JSON.parse(text) as object) : undefined;
  writes.push([`${request.method} ${pathname.replace('/api/v2/', '')}${search}`, body]);
  return HttpResponse.json(body ?? {});
};

const asAdmin = (): void => server.use(signedInAs({...ME, isAdmin: true}));
const rowOf = async (name: string): Promise<HTMLElement> => (await screen.findByRole('cell', {name})).closest('tr')!;

beforeEach(() => {
  writes = [];
  listed = [];
  server.use(
    http.get('*/api/v2/policytemplates', ({request}) => {
      listed.push(new URL(request.url).search);
      return HttpResponse.json([GLOBAL, OWN]);
    }),
    http.post('*/api/v2/policytemplates', record),
    http.patch('*/api/v2/policytemplates/:name', record),
    http.delete('*/api/v2/policytemplates/:name', record),
  );
});

it('shows global templates in a project, but does not let the user change them', async () => {
  openPage('/projects/p1/kyvernopolicies');
  const global = await rowOf('global');
  const own = await rowOf('own');
  expect(listed[0]).toBe('?project_id=p1');
  expect(within(global).getByText('Inactive')).toBeInTheDocument();
  expect(within(own).getByText('Active')).toBeInTheDocument();
  await waitFor(() => expect(within(own).getByRole('button', {name: 'Edit Policy Template'})).toBeEnabled());
  expect(within(own).getByRole('switch', {name: 'Default own'})).toHaveAttribute('aria-disabled', 'true');
  expect(within(own).queryByRole('button', {name: /Create a copy/})).not.toBeInTheDocument();
  expect(within(global).getByRole('switch', {name: 'Enforce global'})).toHaveAttribute('aria-disabled', 'true');
  expect(within(global).getByRole('button', {name: 'Edit Policy Template'})).toBeDisabled();
  expect(within(global).getByRole('button', {name: 'Delete Policy Template'})).toBeDisabled();
});

it('copies a global template into the project', async () => {
  const user = userEvent.setup();
  openPage('/projects/p1/kyvernopolicies');
  const copy = await screen.findByRole('button', {name: /Create a copy/});
  await waitFor(() => expect(copy).toBeEnabled());
  await user.click(screen.getByRole('button', {name: /Create a copy/}));
  const dialog = await screen.findByRole('dialog', {name: 'Create Policy Template'});
  expect(within(dialog).getByLabelText(/^Scope/)).toHaveValue('Project');
  expect(within(dialog).getByLabelText(/^Project/)).toHaveValue('Shop');
  await user.type(within(dialog).getByLabelText(/^Name(?!s)/), 'copy');
  await user.click(within(dialog).getByRole('button', {name: 'Create Template'}));
  expect(await screen.findByText('Created policy template copy')).toBeInTheDocument();
  expect(writes).toEqual([
    [
      'POST policytemplates',
      {
        name: 'copy',
        spec: {
          title: 'global',
          description: 'Text',
          category: 'Security',
          severity: '',
          visibility: 'Project',
          projectID: 'p1',
          default: false,
          enforced: false,
          namespacedPolicy: false,
          target: {clusterSelector: {matchLabels: {env: 'prod'}}},
          policySpec: {rules: []},
        },
      },
    ],
  ]);
});

it('creates a global template in the admin panel', async () => {
  asAdmin();
  const user = userEvent.setup();
  openPage('/settings/kyvernopolicies');
  await rowOf('global');
  expect(listed[0]).toBe('');
  expect(screen.queryByText('Status')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', {name: 'Create Policy Template'}));
  const dialog = await screen.findByRole('dialog');
  const submit = within(dialog).getByRole('button', {name: 'Create Template'});
  const yaml = within(dialog).getByLabelText(/^policySpec/);
  await user.click(submit);
  expect(await within(dialog).findAllByText('Required')).toHaveLength(4);
  fireEvent.change(yaml, {target: {value: 'a: ['}});
  expect(await within(dialog).findByText(/Invalid YAML/)).toBeInTheDocument();

  await user.type(within(dialog).getByLabelText(/^Name(?!s)/), 'new');
  await user.type(within(dialog).getByLabelText(/^Title/), 'Title');
  await user.type(within(dialog).getByLabelText(/^Description/), 'About');
  await user.click(within(dialog).getByRole('combobox', {name: /Severity/}));
  await user.click(await screen.findByRole('option', {name: 'high'}));
  await user.click(within(dialog).getByRole('checkbox', {name: 'Namespaced Policy'}));
  await user.click(within(dialog).getByRole('checkbox', {name: 'Enforce Policy'}));
  expect(within(dialog).getByRole('checkbox', {name: 'Namespaced Policy'})).not.toBeChecked();
  fireEvent.change(yaml, {target: {value: 'validationFailureAction: Audit\nrules: []\n'}});
  await user.click(submit);
  expect(await screen.findByText('Created policy template new')).toBeInTheDocument();
  expect(writes).toEqual([
    [
      'POST policytemplates',
      {
        name: 'new',
        spec: {
          title: 'Title',
          description: 'About',
          category: '',
          severity: 'high',
          visibility: 'Global',
          projectID: '',
          default: false,
          enforced: true,
          namespacedPolicy: false,
          target: {projectSelector: {matchLabels: {}}, clusterSelector: {matchLabels: {}}},
          policySpec: {validationFailureAction: 'Audit', rules: []},
        },
      },
    ],
  ]);
});

it('edits and switches a template', async () => {
  const user = userEvent.setup();
  openPage('/projects/p1/kyvernopolicies');
  const own = await rowOf('own');
  await waitFor(() => expect(within(own).getByRole('button', {name: 'Edit Policy Template'})).toBeEnabled());
  await user.click(within(own).getByRole('switch', {name: 'Enforce own'}));
  expect(await screen.findByText('Updated the own policy template.')).toBeInTheDocument();
  expect(writes).toEqual([['PATCH policytemplates/own', {name: 'own', spec: {...OWN.spec, enforced: false}}]]);

  await user.click(within(await rowOf('own')).getByRole('button', {name: 'Edit Policy Template'}));
  // The notification is a dialog too.
  const dialog = await screen.findByRole('dialog', {name: 'Edit Policy Template'});
  expect(within(dialog).getByLabelText(/^policySpec/)).toHaveValue('rules: []\n');
  await user.type(within(dialog).getByLabelText(/^Category/), 'New');
  await user.click(within(dialog).getByRole('button', {name: 'Edit Template'}));
  expect(await screen.findByText('Updated policy template own')).toBeInTheDocument();
  expect(writes[1]).toMatchObject([
    'PATCH policytemplates/own',
    {name: 'own', spec: {category: 'New', visibility: 'Project', projectID: 'p1'}},
  ]);
});

it.each([
  ['/projects/p1/kyvernopolicies', 'own', '?project_id=p1'],
  ['/settings/kyvernopolicies', 'global', ''],
])('deletes a template on %s', async (path, name, search) => {
  if (!search) {
    asAdmin();
  }
  const user = userEvent.setup();
  openPage(path);
  const row = await rowOf(name);
  await waitFor(() => expect(within(row).getByRole('button', {name: 'Delete Policy Template'})).toBeEnabled());
  await user.click(within(row).getByRole('button', {name: 'Delete Policy Template'}));
  const dialog = await screen.findByRole('alertdialog');
  expect(dialog).toHaveTextContent(`Delete ${name} policy template permanently?`);
  await user.click(within(dialog).getByRole('button', {name: 'Delete'}));
  expect(await screen.findByText(`Deleting the ${name} policy template`)).toBeInTheDocument();
  expect(writes).toEqual([[`DELETE policytemplates/${name}${search}`, undefined]]);
});

it('allows viewers no changes', async () => {
  server.use(signedInAs({...ME, projects: [{id: 'p1', group: 'viewers'}]}));
  openPage('/projects/p1/kyvernopolicies');
  const own = await rowOf('own');
  expect(screen.getByRole('button', {name: 'Create Policy Template'})).toBeDisabled();
  within(own)
    .getAllByRole('button')
    .forEach(element => expect(element).toBeDisabled());
  expect(within(own).getByRole('switch', {name: 'Enforce own'})).toHaveAttribute('aria-disabled', 'true');
});

function showCluster(
  bindings: PolicyBinding[],
  {health = HEALTHY, labels}: {health?: object; labels?: Cluster['labels']} = {},
): void {
  server.use(
    http.get(BINDINGS, () => HttpResponse.json(bindings)),
    http.get('*/api/v2/projects/p1/clusters/c1/health', () => HttpResponse.json(health)),
    http.get('*/api/v2/projects/p1/clusters/c1/namespaces', () => HttpResponse.json([{name: 'default'}])),
    http.post(BINDINGS, record),
    http.delete(`${BINDINGS}/:name`, record),
  );
  // The routes do not contain the cluster details yet. The rules for owners are not needed: the API decides.
  render(
    <AppProviders config={{config: {}, groups: {}, version: {}}} queryClient={createQueryClient(() => false)}>
      <ClusterKyvernoPolicies projectId="p1" cluster={{id: 'c1', name: 'prod', labels}} />
    </AppProviders>,
  );
}

it('lists the policies of a cluster, and does not delete enforced ones', async () => {
  const user = userEvent.setup();
  showCluster([
    {name: 'own', spec: {policyTemplateRef: {name: 'own'}}},
    {name: 'free', spec: {policyTemplateRef: {name: 'gone'}, kyvernoPolicyNamespace: {name: 'default'}}},
  ]);
  const own = await rowOf('own');
  const free = await rowOf('free');
  expect(within(own).getByText('Not Namespaced Policy')).toBeInTheDocument();
  expect(within(free).getByText('default')).toBeInTheDocument();
  await waitFor(() => expect(within(free).getByRole('button', {name: 'Delete Policy'})).toBeEnabled());
  expect(within(own).getByRole('button', {name: 'Delete Policy'})).toBeDisabled();
  expect(within(free).getByRole('button', {name: 'View Template'})).toBeDisabled();

  await user.click(within(own).getByRole('button', {name: 'View Template'}));
  const manifest = await screen.findByRole('dialog', {name: 'own Policy Template'});
  expect(within(manifest).getByLabelText('Manifest')).toHaveValue(
    'name: own\nspec:\n  title: own\n  description: Text\n  policySpec:\n    rules: []\n',
  );
  await user.click(within(manifest).getByRole('button', {name: 'Got It'}));

  await user.click(within(await rowOf('free')).getByRole('button', {name: 'Delete Policy'}));
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', {name: 'Delete'}));
  await waitFor(() => expect(writes).toEqual([['DELETE projects/p1/clusters/c1/policybindings/free', undefined]]));
});

it('adds a policy that needs a namespace', async () => {
  const namespaced = template('spaced', {namespacedPolicy: true});
  server.use(http.get('*/api/v2/policytemplates', () => HttpResponse.json([GLOBAL, OWN, namespaced])));
  const user = userEvent.setup();
  showCluster([{name: 'own', spec: {policyTemplateRef: {name: 'own'}}}], {labels: {env: 'dev'}});
  await rowOf('own');
  await waitFor(() => expect(screen.getByRole('button', {name: 'Add Policy'})).toBeEnabled());
  await user.click(screen.getByRole('button', {name: 'Add Policy'}));
  const dialog = await screen.findByRole('dialog');
  await user.click(within(dialog).getByRole('combobox', {name: /Policy Template/}));
  // One is already used, the labels of the other one do not match.
  expect((await screen.findAllByRole('option')).map(option => option.textContent)).toEqual(['spaced']);
  await user.click(screen.getByRole('option', {name: 'spaced'}));
  await user.click(within(dialog).getByRole('button', {name: 'Add'}));
  expect(await within(dialog).findByText('Required')).toBeInTheDocument();
  await user.type(within(dialog).getByRole('combobox', {name: /Namespace/}), 'mine');
  await user.tab();
  await user.click(within(dialog).getByRole('button', {name: 'Add'}));
  await waitFor(() =>
    expect(writes).toEqual([
      [
        'POST projects/p1/clusters/c1/policybindings',
        {name: 'spaced', spec: {policyTemplateRef: {name: 'spaced'}, kyvernoPolicyNamespace: {name: 'mine'}}},
      ],
    ]),
  );
});

it('does not add policies while Kyverno is not running', async () => {
  showCluster([], {health: {...HEALTHY, kyverno: 'HealthStatusDown'}});
  expect(await screen.findByText('No policies available.')).toBeInTheDocument();
  expect(screen.getByRole('button', {name: 'Add Policy'})).toBeDisabled();
});
