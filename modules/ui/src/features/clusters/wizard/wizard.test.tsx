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
import userEvent, {type UserEvent} from '@testing-library/user-event';
import {http, HttpResponse} from 'msw';
import {act} from 'react';
import {beforeEach, expect, it} from 'vitest';
import type {ClusterTemplate, CreateClusterSpec} from '@/api/generated';
import {fill} from '@/test/forms';
import {recording, withoutEmpty} from '@/test/recordings';
import {openPage, renderPart} from '@/test/render';
import {answer, record} from '@/test/requests';
import {server} from '@/test/server';
import {splitLocation} from './provider-step';
import {ClusterSummary} from './summary';
import {defaultCluster} from './test-defaults';

const SETTINGS = {enableDashboard: true};
const TOKEN = 'a'.repeat(64);
const NAME = 'km-wizard-cluster-name-input-x';
const dc = (name: string, spec: object) => ({metadata: {name}, spec: {seed: 's', country: 'DE', ...spec}});

const AUTOSCALER = {name: 'cluster-autoscaler', spec: {versions: [{version: '1.0.0'}]}};
const MONITORING = {name: 'monitoring', spec: {default: true, versions: [{version: '2.0.0'}]}};
const withDefaultApplication = (): void =>
  answer({
    '/api/v2/applicationdefinitions': [AUTOSCALER, MONITORING],
    '/api/v2/applicationdefinitions/shop': {name: 'shop', spec: {}},
    '/api/v2/applicationdefinitions/monitoring': MONITORING,
  });

async function enableAutoscaler(user: UserEvent): Promise<void> {
  const enable = await screen.findByRole('checkbox', {name: 'Enable Cluster Autoscaler Application'});
  await waitFor(() => expect(enable).toBeEnabled());
  await user.click(enable);
}

const applicationsOf = (body: unknown): string[] =>
  (body as CreateClusterSpec).applications!.map(({name = ''}) => name).toSorted();

beforeEach(() => {
  answer({
    '/api/v1/dc': [
      dc('dc-hetzner', {provider: 'hetzner', location: 'Hetzner (fsn1)', hetzner: {}}),
      dc('dc-gcp', {provider: 'gcp', location: 'Europe West', ipv6Enabled: true, gcp: {}}),
      dc('dc-bringyourown', {provider: 'bringyourown', location: 'Hamburg', bringyourown: {}}),
    ],
    '/api/v1/labels/system': {},
    '/api/v1/admission/plugins/1.33.4': ['EventRateLimit'],
    '/api/v1/projects/p1/sshkeys': [{id: 'k1', name: 'laptop'}],
    '/api/v2/applicationdefinitions': [],
    '/api/v2/applicationdefinitions/cilium': {name: 'cilium', spec: {}},
    '/api/v2/applicationdefinitions/cluster-autoscaler': AUTOSCALER,
    '/api/v2/projects/p1/providers/gcp/networks': [],
    '/api/v2/applicationsettings': {},
    '/api/v2/cni/cilium/versions': {cniDefaultVersion: '1.17.7', versions: ['1.17.7']},
    '/api/v2/seeds/s/settings': {},
    '/api/v2/seeds/s/operatingsystemprofiles': [
      {name: 'osp-ubuntu', operatingSystem: 'ubuntu', supportedCloudProviders: ['hetzner']},
    ],
    '/api/v2/userclusterconfig/admissionplugins': {},
    '/api/v2/projects/p1/providers/hetzner/sizes': {standard: [{name: 'production', cores: 2, memory: 4}]},
    ...Object.fromEntries(
      (['hetzner', 'gcp', 'bringyourown'] as const).flatMap(provider => [
        [`/api/v2/providers/${provider}/versions`, [{version: '1.32.8'}, {version: '1.33.4', default: true}]],
        [`/api/v2/providers/${provider}/dc/dc-${provider}/defaultcluster`, defaultCluster(provider)],
        [`/api/v2/projects/p1/providers/${provider}/presets`, {items: [{name: 'my-preset'}]}],
      ]),
    ),
  } as Parameters<typeof answer>[0]);
});

const step = (name: string): Promise<HTMLElement> => screen.findByRole('group', {name});
const next = (user: UserEvent): Promise<void> => user.click(screen.getByRole('button', {name: 'Next'}));

async function start(user: UserEvent, provider: string, datacenter: RegExp): Promise<HTMLElement> {
  await user.click(await screen.findByRole('button', {name: provider}));
  await user.click(screen.getByRole('button', {name: datacenter}));
  await screen.findByRole('textbox', {name: /^Name/});
  return step('Cluster');
}

/** Goes from the step for the nodes to the summary. */
async function finishNodes(user: UserEvent): Promise<HTMLElement> {
  const nodes = await step('Initial Nodes');
  await waitFor(() =>
    expect(within(nodes).getByRole('combobox', {name: /Node Type/})).toHaveDisplayValue(/production/),
  );
  await waitFor(() =>
    expect(within(nodes).getByRole('combobox', {name: /Operating System Profile/})).toHaveDisplayValue('osp-ubuntu'),
  );
  await next(user);
  await step('Applications');
  await next(user);
  return step('Summary');
}

it('creates a cluster with all steps, and adds the SSH keys', async () => {
  const user = userEvent.setup();
  const created = record('post', '/api/v2/projects/p1/clusters', {id: 'c1', name: NAME});
  const keys = record('put', '/api/v2/projects/p1/clusters/c1/sshkeys/k1');
  const router = openPage('/projects/p1/wizard', {settings: SETTINGS});

  const cluster = await start(user, 'Hetzner', /Hetzner \(DE\)/);
  await next(user);
  expect(await screen.findByText('Some entries are missing or not valid')).toBeInTheDocument();
  await fill(user, cluster, /^Name/, NAME);
  await user.click(within(cluster).getByRole('combobox', {name: 'SSH Keys'}));
  await user.click(await screen.findByRole('option', {name: 'laptop'}));
  await user.keyboard('{Escape}');
  await next(user);

  const settings = await step('Settings');
  await next(user);
  expect(await within(settings).findByText('Required')).toBeInTheDocument();
  await fill(user, settings, /^Token/, TOKEN);
  await fill(user, settings, /^Network/, 'network-x');
  expect(within(settings).getByRole('combobox', {name: 'Provider Preset'})).toBeDisabled();

  // Going back keeps the entries.
  await user.click(screen.getByRole('button', {name: 'Back'}));
  await step('Cluster');
  await user.click(screen.getByRole('button', {name: 'Back'}));
  await screen.findByRole('button', {name: 'Hetzner'});
  await next(user);
  expect(within(await step('Cluster')).getByLabelText(/^Name/)).toHaveValue(NAME);
  await next(user);
  await step('Settings');
  await next(user);

  await fill(user, await step('Initial Nodes'), /^Name/, 'km-node-name-input-x');
  const summary = await finishNodes(user);
  expect(summary).toHaveTextContent('SSH Keyslaptop');
  expect(summary).toHaveTextContent('Version1.33.4');
  expect(summary).toHaveTextContent('Node Typeproduction');

  await user.click(screen.getByRole('button', {name: 'Create Cluster'}));
  await waitFor(() => expect(keys).toHaveLength(1));
  expect(created).toHaveLength(1);
  expect(withoutEmpty(created[0]!.body)).toEqual(withoutEmpty(recording('hetzner', 'full').body));
  await waitFor(() => expect(router.state.location.pathname).toBe('/projects/p1/clusters/c1'));
});

it('goes to the previous step with the back button of the browser, and keeps the entries', async () => {
  const user = userEvent.setup();
  const router = openPage('/projects/p1/clusters', {settings: SETTINGS});
  await act(() => router.navigate('/projects/p1/wizard', {state: {mode: 'create-user-cluster'}}));
  await fill(user, await start(user, 'Hetzner', /Hetzner \(DE\)/), /^Name/, NAME);
  await next(user);
  await step('Settings');

  await act(() => router.navigate(-1));
  expect(within(await step('Cluster')).getByLabelText(/^Name/)).toHaveValue(NAME);
  // Only the button of the wizard goes forward, because it checks the entries.
  await act(() => router.navigate(1));
  expect(await step('Cluster')).toBeInTheDocument();
  await next(user);
  expect(await step('Settings')).toBeInTheDocument();

  await act(() => router.navigate(-1));
  await step('Cluster');
  await act(() => router.navigate(-1));
  expect(await screen.findByRole('button', {name: 'Hetzner'})).toBeInTheDocument();
  expect(router.state.location.state).toEqual({mode: 'create-user-cluster'});
  await act(() => router.navigate(-1));
  await waitFor(() => expect(router.state.location.pathname).toBe('/projects/p1/clusters'));
});

it('starts again at the first step when the user returns from another page', async () => {
  const user = userEvent.setup();
  const router = openPage('/projects/p1/wizard', {settings: SETTINGS});
  await fill(user, await start(user, 'Hetzner', /Hetzner \(DE\)/), /^Name/, NAME);
  await next(user);
  await step('Settings');
  await act(() => router.navigate('/projects/p1/members'));
  await waitFor(() => expect(screen.queryByRole('group', {name: 'Settings'})).not.toBeInTheDocument());

  await act(() => router.navigate(-1));
  expect(await screen.findByRole('button', {name: 'Hetzner'})).toBeInTheDocument();
  await waitFor(() => expect(router.state.location.state).toBeNull());
});

it('takes an error away as soon as the field is right', async () => {
  const user = userEvent.setup();
  openPage('/projects/p1/wizard', {settings: SETTINGS});
  await user.click(await screen.findByRole('button', {name: 'Hetzner'}));
  await user.click(screen.getByRole('button', {name: /fsn1|Hetzner \(DE\)/}));
  const name = await screen.findByRole('textbox', {name: 'Name'});
  await user.click(screen.getByRole('button', {name: 'Next'}));
  await waitFor(() => expect(name).toBeInvalid());

  await user.type(name, 'web-1');
  await waitFor(() => expect(name).toBeValid());
  expect(name).toHaveFocus();
});

it('uses a preset instead of credentials', async () => {
  const user = userEvent.setup();
  const created = record('post', '/api/v2/projects/p1/clusters', {id: 'c1', name: NAME});
  openPage('/projects/p1/wizard', {settings: SETTINGS});
  await fill(user, await start(user, 'Hetzner', /Hetzner \(DE\)/), /^Name/, NAME);
  await next(user);
  const settings = await step('Settings');
  await user.click(within(settings).getByRole('combobox', {name: 'Provider Preset'}));
  await user.click(await screen.findByRole('option', {name: 'my-preset'}));
  expect(within(settings).getByLabelText(/^Token/)).toBeDisabled();
  await next(user);
  await fill(user, await step('Initial Nodes'), /^Name/, 'km-node-name-input-x');
  expect(await finishNodes(user)).toHaveTextContent('Presetmy-preset');
  await user.click(screen.getByRole('button', {name: 'Create Cluster'}));
  await waitFor(() => expect(created).toHaveLength(1));
  expect(created[0]!.body).toMatchObject({cluster: {credential: 'my-preset', spec: {cloud: {hetzner: {token: ''}}}}});
});

it('needs networks on GCP for dual stack, also with a preset', async () => {
  const user = userEvent.setup();
  openPage('/projects/p1/wizard', {settings: SETTINGS});
  const cluster = await start(user, 'Google Cloud', /Europe West/);
  await fill(user, cluster, /^Name/, NAME);
  await user.click(within(cluster).getByRole('radio', {name: /Dual Stack/}));
  await next(user);
  // The networks for IPv6 are in a part that was closed.
  await fill(user, cluster, /IPv6 Pods CIDR/, 'fd01::/48');
  await fill(user, cluster, /IPv6 Services CIDR/, 'fd02::/120');
  await next(user);
  const settings = await step('Settings');
  await user.click(within(settings).getByRole('combobox', {name: 'Provider Preset'}));
  await user.click(await screen.findByRole('option', {name: 'my-preset'}));
  await next(user);
  await waitFor(() => expect(within(settings).getAllByText('Required')).toHaveLength(2));
});

it('leaves out the steps that do not apply to clusters without managed machines', async () => {
  const user = userEvent.setup();
  const created = record('post', '/api/v2/projects/p1/clusters', {id: 'c1', name: NAME});
  openPage('/projects/p1/wizard', {settings: SETTINGS});
  await fill(user, await start(user, 'kubeAdm', /Hamburg/), /^Name/, NAME);
  await next(user);
  await step('Applications');
  await next(user);
  const summary = await step('Summary');
  expect(within(summary).queryByRole('heading', {name: 'Initial Nodes'})).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', {name: 'Create Cluster'}));
  await waitFor(() => expect(created).toHaveLength(1));
  expect(withoutEmpty(created[0]!.body)).toEqual(withoutEmpty(recording('bringyourown', 'min').body));
});

it('disables the creation when the quota is exceeded', async () => {
  const user = userEvent.setup();
  answer({'/api/v2/projects/p1/quota': {quota: {cpu: 1}, status: {globalUsage: {cpu: 1}}}});
  record('post', '/api/v2/projects/p1/quotacalculation', {calculatedQuota: {cpu: 3}});
  openPage('/projects/p1/wizard', {settings: SETTINGS});
  await fill(user, await start(user, 'Hetzner', /Hetzner \(DE\)/), /^Name/, NAME);
  await next(user);
  await fill(user, await step('Settings'), /^Token/, TOKEN);
  await next(user);
  expect(await screen.findByText('Quota exceeded. In the last step cluster creation is disabled.')).toBeInTheDocument();
  await finishNodes(user);
  expect(screen.getByRole('button', {name: 'Create Cluster'})).toBeDisabled();
  expect(screen.getByRole('button', {name: 'Save Cluster Template'})).toBeEnabled();
});

it('installs the default applications and the autoscaler from the step for the nodes, each once', async () => {
  const user = userEvent.setup();
  withDefaultApplication();
  const created = record('post', '/api/v2/projects/p1/clusters', {id: 'c1', name: NAME});
  openPage('/projects/p1/wizard', {settings: SETTINGS});
  await fill(user, await start(user, 'Hetzner', /Hetzner \(DE\)/), /^Name/, NAME);
  await next(user);
  await fill(user, await step('Settings'), /^Token/, TOKEN);
  await next(user);
  await enableAutoscaler(user);
  await fill(user, await step('Initial Nodes'), /Min Replicas/, '1');
  await fill(user, await step('Initial Nodes'), /Max Replicas/, '5');
  await finishNodes(user);
  await user.click(screen.getByRole('button', {name: 'Create Cluster'}));
  await waitFor(() => expect(created).toHaveLength(1));
  expect(applicationsOf(created[0]!.body)).toEqual(['cluster-autoscaler', 'monitoring']);
  expect(created[0]!.body).toMatchObject({nodeDeployment: {spec: {maxReplicas: 5}}});
});

it.each(['', '/monitoring'])('waits for the default applications when loading %s fails', async path => {
  const user = userEvent.setup();
  withDefaultApplication();
  server.use(
    http.get(`*/api/v2/applicationdefinitions${path}`, () => new HttpResponse('no luck', {status: 403}), {once: true}),
  );
  openPage('/projects/p1/wizard', {settings: SETTINGS});
  await user.click(await screen.findByRole('button', {name: 'Hetzner'}));
  await user.click(screen.getByRole('button', {name: /Hetzner \(DE\)/}));
  const retry = await screen.findByRole('button', {name: 'Retry'});
  expect(screen.queryByRole('textbox', {name: /^Name/})).not.toBeInTheDocument();
  await user.click(retry);
  expect(await screen.findByRole('textbox', {name: /^Name/})).toBeInTheDocument();
});

it('goes on without the settings of the seed when they cannot be loaded', async () => {
  server.use(http.get('*/api/v2/seeds/s/settings', () => new HttpResponse(null, {status: 404})));
  const user = userEvent.setup();
  openPage('/projects/p1/wizard', {settings: SETTINGS});
  expect(await start(user, 'Hetzner', /Hetzner \(DE\)/)).toBeInTheDocument();
});

it('shows the logos of the providers', async () => {
  openPage('/projects/p1/wizard', {settings: SETTINGS});
  const hetzner = await screen.findByRole('button', {name: 'Hetzner'});
  expect(within(hetzner).getByRole('img')).toHaveAttribute('src', '/assets/images/clouds/hetzner.svg');
});

it('says when there is no datacenter', async () => {
  answer({'/api/v1/dc': []});
  openPage('/projects/p1/wizard', {settings: SETTINGS});
  expect(await screen.findByText(/You need to deploy a seed cluster/)).toBeInTheDocument();
});

const TEMPLATES = '/api/v2/projects/p1/clustertemplates';
const TEMPLATE = {
  id: 't1',
  name: 'web',
  scope: 'project',
  cluster: {
    credential: 'credential-hetzner-x',
    labels: {team: 'a'},
    spec: {...defaultCluster('hetzner').spec, opaIntegration: {enabled: true}},
  },
  nodeDeployment: {
    spec: {
      replicas: 2,
      template: {cloud: {hetzner: {type: 'production', network: ''}}, operatingSystem: {ubuntu: {}}, versions: {}},
    },
  },
  userSshKeys: [{id: 'k1', name: 'laptop'}],
  applications: ['shop', 'monitoring'].map(name => ({
    name,
    creationTimestamp: '2026-01-01T00:00:00Z',
    spec: {applicationRef: {name, version: '1.1.1'}, namespace: {name}},
  })),
} as unknown as ClusterTemplate;

/** Opens the wizard in a mode, and goes to the last step. */
async function openTemplate(user: UserEvent, mode: string, change?: () => Promise<void>) {
  const router = await openTemplatePage(mode);
  await screen.findByRole('textbox', {name: /^Name/});
  const cluster = await step('Cluster');
  expect(within(cluster).getByLabelText<HTMLInputElement>(/^Name/).value).toMatch(/^[a-z]+-[a-z]+-web$/);
  expect(within(cluster).queryByText('Encryption at Rest')).not.toBeInTheDocument();
  await next(user);
  await fill(user, await step('Settings'), /^Token/, TOKEN);
  await next(user);
  await change?.();
  await finishNodes(user);
  return router;
}

async function openTemplatePage(mode: string) {
  withDefaultApplication();
  answer({[`${TEMPLATES}/t1`]: TEMPLATE as never});
  const router = openPage('/projects/p1/clustertemplates', {settings: SETTINGS});
  await router.navigate('/projects/p1/wizard?clusterTemplateID=t1', {state: {mode}});
  return router;
}

it('creates a template, and offers to create a cluster from it', async () => {
  const user = userEvent.setup();
  const saved = record('post', TEMPLATES, {id: 't2', name: 'shop'});
  answer({[TEMPLATES]: [{...TEMPLATE, id: 't2', name: 'shop'}] as never});
  const router = openPage('/projects/p1/clustertemplates', {settings: SETTINGS});
  await router.navigate('/projects/p1/wizard', {state: {mode: 'create-cluster-template'}});
  expect(await screen.findByRole('heading', {name: 'Create Cluster Template'})).toBeInTheDocument();
  await fill(user, await start(user, 'Hetzner', /Hetzner \(DE\)/), /^Name/, NAME);
  await next(user);
  await fill(user, await step('Settings'), /^Token/, TOKEN);
  await next(user);
  await finishNodes(user);
  expect(screen.getByRole('button', {name: 'Save Template'})).toBeEnabled();
  await user.click(screen.getByRole('button', {name: 'Save Template and Create Cluster'}));
  const dialog = await screen.findByRole('dialog');
  await fill(user, dialog, /^Name/, 'shop');
  await user.click(within(dialog).getByRole('button', {name: 'Save Cluster Template'}));
  await waitFor(() => expect(router.state.location.pathname).toBe('/projects/p1/clustertemplates'));
  expect(saved[0]!.body).toMatchObject({name: 'shop', scope: 'user', cluster: {name: NAME}});
  expect(await screen.findByText('Saved the shop cluster template')).toBeInTheDocument();
  expect(await screen.findByText(/Create Clusters from/)).toHaveTextContent('shop');
});

it('changes a template', async () => {
  const user = userEvent.setup();
  const saved = record('put', `${TEMPLATES}/t1`, {id: 't1', name: 'web'});
  const router = await openTemplate(user, 'edit-cluster-template');
  expect(screen.getByRole('heading', {name: 'Edit Cluster Template'})).toBeInTheDocument();
  expect(screen.getByRole('button', {name: 'Save as New Template'})).toBeEnabled();
  await user.click(screen.getByRole('button', {name: 'Save Changes to Template'}));
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByLabelText(/^Name/)).toHaveValue('web');
  await user.click(within(dialog).getByRole('button', {name: 'Save Cluster Template'}));
  expect(await screen.findByText('Updated the web cluster template')).toBeInTheDocument();
  expect(saved[0]!.body).toMatchObject({
    name: 'web',
    scope: 'project',
    cluster: {credential: '', labels: {team: 'a'}, spec: {opaIntegration: {enabled: true}}},
    nodeDeployment: {spec: {replicas: 2}},
    userSshKeys: [{id: 'k1', name: 'laptop'}],
  });
  expect(router.state.location.pathname).toBe('/projects/p1/clustertemplates');
});

it('creates a cluster from a customized template', async () => {
  const user = userEvent.setup();
  const created = record('post', '/api/v2/projects/p1/clusters', {id: 'c1', name: 'x'});
  const keys = record('put', '/api/v2/projects/p1/clusters/c1/sshkeys/k1');
  const router = await openTemplate(user, 'customize-cluster-template', () => enableAutoscaler(user));
  expect(screen.getByRole('heading', {name: 'Customize Cluster Template'})).toBeInTheDocument();
  await user.click(screen.getByRole('button', {name: 'Create Cluster from Customized Template'}));
  await waitFor(() => expect(keys).toHaveLength(1));
  const {cluster, nodeDeployment} = created[0]!.body as {cluster: {name: string}; nodeDeployment: {name: string}};
  expect(cluster.name).toBe(`${nodeDeployment.name}-web`);
  expect(cluster).toMatchObject({credential: '', spec: {cloud: {hetzner: {token: TOKEN}}}});
  // The template keeps its own version of a default application.
  expect(applicationsOf(created[0]!.body)).toEqual(['cluster-autoscaler', 'monitoring', 'shop']);
  expect((created[0]!.body as CreateClusterSpec).applications).toContainEqual(
    expect.objectContaining({
      name: 'monitoring',
      spec: expect.objectContaining({applicationRef: {name: 'monitoring', version: '1.1.1'}}) as object,
    }),
  );
  await waitFor(() => expect(router.state.location.pathname).toBe('/projects/p1/clusters/c1'));
});

it('warns when KubeLB cannot reach the machines', async () => {
  const cluster = {spec: {kubelb: {enabled: true}}};
  const nodes = (assignPublicIP: boolean) => ({
    spec: {template: {cloud: {aws: {assignPublicIP}}, operatingSystem: {}, versions: {}}},
  });
  const props = {cluster, provider: 'aws'} as const;
  renderPart(
    <>
      <ClusterSummary {...props} nodeDeployment={nodes(true) as never} />
      <ClusterSummary {...props} nodeDeployment={nodes(false) as never} />
    </>,
    {settings: SETTINGS},
  );
  expect(await screen.findAllByText(/Please ensure "Assign Public IP" is selected/)).toHaveLength(1);
});

it.each([
  ['Frankfurt', 'Frankfurt', ''],
  ['Hetzner (fsn1)', 'Hetzner', 'fsn1'],
  ['EU - West', 'EU', 'West'],
  ['Azure Europe (West - 1)', 'Europe', 'West - 1'],
])('splits the location "%s"', (text, location, zone) => expect(splitLocation(text)).toEqual({location, zone}));
