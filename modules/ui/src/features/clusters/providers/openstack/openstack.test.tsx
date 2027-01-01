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
import {describe, expect, it} from 'vitest';
import {choose, fill} from '@/test/forms';
import {distinctLookups, renderProvider} from '@/test/provider-form';
import {recording, withoutEmpty, type RecordingMode} from '@/test/recordings';
import {openstack} from '.';
import {clusterDefaults} from './cluster-values';
import {toSeconds} from './nodes';

const flavor = {slug: 'slug-1', vcpus: 2, memory: 4096, disk: 20};
const answers = {
  tenants: [{id: 'id1', name: 'production'}],
  networks: [
    {id: 'id1', name: 'production', external: true},
    {id: 'id2', name: 'staging'},
    {id: 'id3', name: ''},
  ],
  securitygroups: [{id: 'id1', name: 'production'}],
  subnets: [
    {id: 'id2', name: 'staging', ipVersion: 4, tags: ['fast', 'public']},
    {id: 'id6', name: 'six', ipVersion: 6},
  ],
  membersubnets: [{id: 'id2', name: 'staging'}],
  subnetpools: [{id: 'id1', name: 'pool6'}],
  sizes: [{...flavor, slug: 'slug-2', memory: 8192}, flavor],
  availabilityzones: [{name: 'production'}],
  servergroups: [{id: 'id1', name: 'production'}],
  images: [{name: 'ubuntu-24.04'}],
};
const datacenter = {openstack: {images: {ubuntu: 'ubuntu-22.04', flatcar: 'flatcar-3815'}}} as never;
const credentials = {domain: 'domain-x', username: 'username-x', password: 'password-x', projectID: 'projectid-x'};
const nodeSpec = {flavor: 'retired', image: 'old', availabilityZone: 'gone', tags: {team: 'a'}} as never;

const enterCredentials = async (user: UserEvent): Promise<void> => {
  await user.click(screen.getByRole('combobox', {name: /^Domain/}));
  await user.paste('domain-x');
  await fill(user, document.body, /^Username/, 'username-x');
  await fill(user, document.body, /^Password/, 'password-x');
  await fill(user, document.body, /^Project ID/, 'projectid-x');
};
const customizable = (settings: object) => ({
  preset: {name: 'my-preset', providers: [{name: 'openstack', isCustomizable: true, openstack: settings}]} as never,
});
const errorsOf = (schema: typeof openstack.cluster.schema | undefined, changes: object): string[] =>
  schema!.safeParse({...clusterDefaults, ...changes}).error?.issues.map(({path}) => path.join('.')) ?? [];

describe('OpenStack', () => {
  it.each<RecordingMode>(['min', 'full', 'preset'])('sends the same requests as the classic UI (%s)', async mode => {
    const {body, lookups} = recording('openstack', mode);
    const user = userEvent.setup();
    const preset = mode === 'preset' ? 'my-preset' : undefined;
    const view = renderProvider('openstack', openstack, {os: 'ubuntu', preset, datacenter, answers});
    if (!preset) {
      await enterCredentials(user);
    }
    if (mode === 'full') {
      await choose(user, document.body, 'Floating IP Pool', 'production');
      await choose(user, document.body, 'Security Group', 'production');
      await choose(user, document.body, 'Network', 'staging');
      await choose(user, document.body, 'IPv4 Subnet ID', 'staging (id2)');
      await choose(user, document.body, 'Availability Zone', 'production');
      await choose(user, document.body, 'Server Group', 'production');
    }
    await view.ready();

    expect(withoutEmpty({nodePortsAllowedIPRanges: {}, ...view.cloudSpec()})).toEqual(
      withoutEmpty(body.cluster?.spec?.cloud?.openstack),
    );
    expect(withoutEmpty(view.nodeSpec())).toEqual(withoutEmpty(body.nodeDeployment?.spec?.template.cloud.openstack));
    expect(distinctLookups(view.lookups, 'openstack')).toEqual(distinctLookups(lookups, 'openstack'));
    expect(view.quota()).toEqual({diskSizeGB: null, openstackSize: flavor});
  });

  it('uses application credentials', async () => {
    const user = userEvent.setup();
    const view = renderProvider('openstack', openstack, {os: 'ubuntu', cloud: credentials, datacenter, answers});
    await waitFor(() => expect(view.lookups).toHaveLength(6));
    await user.click(screen.getByRole('button', {name: 'Application Credentials'}));
    view.lookups.length = 0;
    await fill(user, document.body, /^Application Credential ID/, 'app');
    await fill(user, document.body, /^Application Credential Secret/, 'secret');
    await waitFor(() => expect(view.lookups).toHaveLength(5));
    for (const [, headers] of view.lookups) {
      expect(headers).toEqual({
        applicationcredentialid: 'app',
        applicationcredentialsecret: 'secret',
        datacentername: 'dc-openstack',
      });
    }
    expect(withoutEmpty(view.cloudSpec())).toEqual({
      applicationCredentialID: 'app',
      applicationCredentialSecret: 'secret',
    });
  });

  it('takes either a project or its ID, and suggests projects', async () => {
    const user = userEvent.setup();
    renderProvider('openstack', openstack, {os: 'ubuntu', datacenter, answers, cloud: {...credentials, projectID: ''}});
    expect(screen.getByLabelText(/^Project ID/)).toBeEnabled();
    await choose(user, document.body, /^Project/, 'production');
    expect(screen.getByLabelText(/^Project ID/)).toBeDisabled();
  });

  it('offers subnets and pools for IPv6 only with dual stack', async () => {
    const cloud = {...credentials, network: 'staging'};
    const user = userEvent.setup();
    const view = renderProvider('openstack', openstack, {os: 'ubuntu', dualStack: true, datacenter, answers, cloud});
    await choose(user, document.body, 'IPv6 Subnet ID', 'six (id6)');
    await choose(user, document.body, 'IPv6 Subnet Pool', 'pool6');
    expect(view.cloudSpec()).toMatchObject({ipv6SubnetID: 'id6', ipv6SubnetPool: 'pool6', subnetID: ''});
    expect(view.lookups.map(([url]) => url)).toContain(
      '/api/v2/projects/p1/providers/openstack/subnetpools?ip_version=6',
    );
  });

  it('removes IPv6 settings without dual stack', async () => {
    const cloud = {...credentials, ipv6SubnetID: 'id6', ipv6SubnetPool: 'pool6'};
    const view = renderProvider('openstack', openstack, {os: 'ubuntu', datacenter, answers, cloud});
    await waitFor(() => expect(view.cloudSpec()).toMatchObject({ipv6SubnetID: '', ipv6SubnetPool: ''}));
    expect(screen.queryByLabelText('IPv6 Subnet Pool')).not.toBeInTheDocument();
  });

  it('lets users change the settings of a customizable preset', async () => {
    const user = userEvent.setup();
    const context = customizable({floatingIPPool: 'hidden-pool', network: 'id2', securityGroups: 'production'});
    const view = renderProvider('openstack', openstack, {
      os: 'ubuntu',
      preset: 'my-preset',
      context,
      datacenter,
      answers: {...answers, networks: [{id: 'id2', name: 'staging'}]},
    });
    await waitFor(() =>
      expect(view.cloudSpec()).toMatchObject({
        floatingIPPool: 'hidden-pool',
        network: 'staging',
        securityGroups: 'production',
      }),
    );
    expect(screen.getByLabelText('Username')).toBeDisabled();
    expect(screen.getByText(/pool from the preset will be used/)).toBeVisible();
    await choose(user, document.body, 'IPv4 Subnet ID', 'staging (id2)');
    expect(view.cloudSpec()).toMatchObject({subnetID: 'id2'});
  });

  it('checks the credentials and the floating IP pool', () => {
    const {schema, presetSchema} = openstack.cluster;
    expect(errorsOf(schema, credentials)).toEqual([]);
    expect(errorsOf(schema, {})).toEqual(['domain', 'username', 'password', 'project', 'projectID']);
    expect(errorsOf(schema, {...credentials, floatingIPRequired: true})).toEqual(['floatingIPPool']);
    expect(errorsOf(schema, {credentials: 'application'})).toEqual([
      'applicationCredentialID',
      'applicationCredentialSecret',
    ]);
    expect(errorsOf(presetSchema, {})).toEqual([]);
    expect(errorsOf(presetSchema, {floatingIPRequired: true})).toEqual(['floatingIPPool']);
  });

  it('sends the ingress hostname', async () => {
    const user = userEvent.setup();
    const view = renderProvider('openstack', openstack, {os: 'ubuntu', preset: 'my-preset', datacenter, answers});
    await user.click(screen.getByRole('checkbox', {name: /Enable Ingress Hostname/}));
    await fill(user, document.body, 'Ingress Hostname Suffix', 'example.com');
    expect(view.cloudSpec()).toMatchObject({enableIngressHostname: true, ingressHostnameSuffix: 'example.com'});
  });

  it('adds and removes load balancer classes', async () => {
    const user = userEvent.setup();
    const view = renderProvider('openstack', openstack, {os: 'ubuntu', cloud: credentials, datacenter, answers});
    const add = screen.getByRole('button', {name: 'Add Load Balancer Class'});
    await user.click(add);
    let dialog = await screen.findByRole('dialog');
    await fill(user, dialog, /Class Name/, 'public');
    await choose(user, dialog, 'Floating Network', 'production (id1)');
    await choose(user, dialog, 'Floating Subnet', 'staging (id2)');
    await choose(user, dialog, 'Floating Subnet Tags', 'fast');
    await user.keyboard('{Escape}');
    await choose(user, dialog, 'Network', 'staging (id2)');
    await choose(user, dialog, 'Member Subnet', 'staging (id2)');
    await user.click(within(dialog).getByRole('button', {name: 'Add Class'}));

    await waitFor(() =>
      expect(view.cloudSpec()).toMatchObject({
        loadBalancerClasses: [
          {
            name: 'public',
            config: {
              floatingNetworkID: 'id1',
              floatingSubnetID: 'id2',
              floatingSubnet: 'staging',
              floatingSubnetTags: 'fast',
              networkID: 'id2',
              memberSubnetID: 'id2',
            },
          },
        ],
      }),
    );
    expect(view.lookups.map(([url]) => url)).toContain(
      '/api/v2/projects/p1/providers/openstack/membersubnets?network_id=id2',
    );

    await user.click(add);
    dialog = await screen.findByRole('dialog');
    await fill(user, dialog, /Class Name/, 'public');
    await user.click(within(dialog).getByRole('button', {name: 'Add Class'}));
    expect(await within(dialog).findByText('Name must be unique.')).toBeVisible();
    await user.click(within(dialog).getByRole('button', {name: 'Cancel'}));

    await user.click(screen.getByRole('button', {name: 'Remove class public'}));
    expect(view.cloudSpec()).not.toHaveProperty('loadBalancerClasses');
  });

  it('keeps what an existing machine has, and uses the credentials of the cluster', async () => {
    const view = renderProvider('openstack', openstack, {
      os: 'ubuntu',
      clusterId: 'c1',
      nodeSpec,
      datacenter,
      answers,
      settings: {providerConfiguration: {openStack: {enableImageDiscovery: true}}} as never,
    });
    await waitFor(() => expect(view.lookups).toHaveLength(4));
    const base = '/api/v2/projects/p1/clusters/c1/providers/openstack';
    expect(view.lookups).toEqual(
      expect.arrayContaining([
        [`${base}/sizes`, {}],
        [`${base}/servergroups`, {}],
        [`${base}/availabilityzones`, {}],
        [`${base}/images?os=ubuntu`, {}],
      ]),
    );
    await waitFor(() => expect(screen.getByRole('combobox', {name: /^Flavor/})).toHaveValue('retired'));
    expect(view.nodeSpec()).toMatchObject({
      flavor: 'retired',
      image: 'old',
      availabilityZone: 'gone',
      tags: {team: 'a'},
    });
    // The cluster has no floating IP pool.
    expect(screen.getByRole('checkbox', {name: /Allocate Floating IP/})).toHaveAttribute('aria-disabled', 'true');
  });

  it('changes the image with the operating system, and to one that the project has', async () => {
    const user = userEvent.setup();
    const view = renderProvider('openstack', openstack, {
      os: 'ubuntu',
      preset: 'my-preset',
      datacenter,
      answers,
      settings: {providerConfiguration: {openStack: {enableImageDiscovery: true}}} as never,
    });
    await view.ready();
    await waitFor(() => expect(screen.getByRole('combobox', {name: /^Image/})).toBeEnabled());
    await choose(user, document.body, /^Image/, 'ubuntu-24.04');
    expect(view.nodeSpec()).toMatchObject({image: 'ubuntu-24.04'});
    view.form().setValue('nodes.os', 'flatcar');
    await waitFor(() => expect(view.nodeSpec()).toMatchObject({image: 'flatcar-3815'}));
  });

  it('follows what the datacenter and the administrator enforce', async () => {
    const user = userEvent.setup();
    const view = renderProvider('openstack', openstack, {
      os: 'ubuntu',
      preset: 'my-preset',
      datacenter: {openstack: {images: {ubuntu: 'u'}, enforceFloatingIP: true, enableConfigDrive: true}} as never,
      answers,
      settings: {providerConfiguration: {openStack: {enforceCustomDisk: true}}} as never,
    });
    await waitFor(() => expect(view.nodeSpec()).toMatchObject({useFloatingIP: true, configDrive: true}));
    const isValid = () => openstack.nodes!.schema.safeParse(view.form().getValues('nodes.cloud')).success;
    expect(isValid()).toBe(false);
    await fill(user, document.body, /Disk Size/, '50');
    await view.ready();
    expect(view.nodeSpec()).toMatchObject({diskSize: 50});
    expect(view.quota()).toEqual({diskSizeGB: 50, openstackSize: flavor});
  });

  it('reads durations', () => {
    expect(toSeconds('5s')).toBe(5);
    expect(toSeconds('1h2m3s')).toBe(3723);
    expect(toSeconds('0s')).toBe(0);
  });

  it('summarizes load balancer classes by name', () => {
    const lines = openstack.cluster.summary!({loadBalancerClasses: [{name: 'a'}, {name: 'b'}]});
    expect(lines).toContainEqual(['LoadBalancer Classes', ['a', 'b']]);
  });
});
