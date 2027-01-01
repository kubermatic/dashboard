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

import {useEffect, type ReactNode} from 'react';
import {useFormContext, useWatch} from 'react-hook-form';
import type {OpenStackApiPreset, OpenstackCloudSpec, Preset} from '@/api/generated';
import {CheckField, TextField, toOptions} from '@/components/form-fields';
import {sortBy, useCloud} from '../cloud';
import {nameOptions} from '../form-parts';
import {useHiddenValue} from '../hidden-value';
import {LookupField} from '../lookup-field';
import type {ProviderForm} from '../types';
import {clusterDefaults, clusterSchema, presetSchema, toClusterSpec, type ClusterValues} from './cluster-values';
import {CredentialFields} from './credentials';
import {LoadBalancerClasses} from './load-balancer-classes';
import {useHasCredentials, useIPv6SubnetPools, useNetworks, useSecurityGroups, useSubnets} from './lookups';

interface Form {
  cloud: ClusterValues;
}

const CREDENTIALS_FIRST = 'Please enter your credentials first.';

/** What a preset sets and the user may change. Undefined when nothing may be changed. */
function customizable(preset?: Preset): OpenStackApiPreset | undefined {
  const provider = preset?.providers?.find(({name}) => name === 'openstack');
  return provider?.isCustomizable ? (provider.openstack ?? {}) : undefined;
}

/** Fills in the settings of a customizable preset once, and removes them with the preset. */
function useCustomizablePreset(preset: Preset | undefined, settings: OpenStackApiPreset | undefined): void {
  const {control, setValue} = useFormContext<Form>();
  const applied = useWatch({control, name: 'cloud.appliedPreset'});
  const name = preset?.name ?? '';
  useEffect(() => {
    if (applied === name) {
      return;
    }
    setValue('cloud.appliedPreset', name);
    setValue('cloud.floatingIPPool', settings?.floatingIPPool ?? '');
    setValue('cloud.securityGroups', settings?.securityGroups ?? '');
    setValue('cloud.network', settings?.network ?? '');
    setValue('cloud.subnetID', settings?.subnetID ?? '');
    setValue('cloud.ipv6SubnetID', '');
    setValue('cloud.ipv6SubnetPool', '');
    setValue('cloud.loadBalancerClasses', []);
  }, [applied, name, settings, setValue]);
}

function Fields(): ReactNode {
  const {control, setValue} = useFormContext<Form>();
  const {preset, datacenter, dualStack} = useCloud<OpenstackCloudSpec>();
  const [network, ipv6SubnetID, ipv6SubnetPool, hasIngressHostname] = useWatch({
    control,
    name: ['cloud.network', 'cloud.ipv6SubnetID', 'cloud.ipv6SubnetPool', 'cloud.enableIngressHostname'],
  });
  const settings = customizable(preset);
  const isDisabled = !!preset && !settings;
  const isFloatingIPRequired = !!datacenter.spec?.openstack?.enforceFloatingIP;
  useCustomizablePreset(preset, settings);
  // A preset that cannot be changed contains the pool.
  useHiddenValue('cloud.floatingIPRequired', isFloatingIPRequired && !isDisabled);

  const hasCredentials = useHasCredentials();
  const networks = useNetworks(!isDisabled);
  const securityGroups = useSecurityGroups(!isDisabled);
  const subnets = useSubnets(isDisabled ? '' : network);
  const pools = useIPv6SubnetPools(!isDisabled && dualStack);

  useEffect(() => {
    if (!dualStack && (ipv6SubnetID || ipv6SubnetPool)) {
      setValue('cloud.ipv6SubnetID', '');
      setValue('cloud.ipv6SubnetPool', '');
    }
  }, [dualStack, ipv6SubnetID, ipv6SubnetPool, setValue]);

  const sorted = sortBy(networks.data, ({name}) => name);
  const externalNames = sorted.filter(({external}) => external).map(({name = ''}) => name);
  // The pool of a preset may be one that the user cannot see.
  const floatingIPPools = [...new Set([...externalNames, settings?.floatingIPPool ?? ''])].filter(Boolean);
  const internal = sorted.filter(({external}) => !external);
  // The cluster refers to the name. A preset may contain the ID.
  const selected = internal.find(({id, name}) => (name || id) === network || id === network);
  const subnetOptions = (version: number) =>
    sortBy(subnets.data, ({name}) => name)
      .filter(({ipVersion}) => ipVersion === version)
      .map(({id = '', name}) => ({value: id, label: `${name} (${id})`}));

  const hint = hasCredentials ? undefined : CREDENTIALS_FIRST;
  const subnetHint =
    isDisabled || (hasCredentials && network) ? undefined : 'Please enter your credentials and network first.';
  return (
    <>
      <CredentialFields />
      <LookupField
        control={control}
        name="cloud.floatingIPPool"
        label="Floating IP Pool"
        description={
          settings?.floatingIPPool && networks.data && externalNames.length === 0
            ? 'No floating IP pools available so floating IP pool from the preset will be used.'
            : hint
        }
        required={isFloatingIPRequired && !isDisabled}
        disabled={isDisabled}
        lookup={networks}
        options={toOptions(floatingIPPools)}
        fallback=""
      />
      <LookupField
        control={control}
        name="cloud.securityGroups"
        label="Security Group"
        description={hint}
        disabled={isDisabled}
        lookup={securityGroups}
        options={nameOptions(sortBy(securityGroups.data, ({name}) => name))}
        fallback=""
      />
      <LookupField
        control={control}
        name="cloud.network"
        label="Network"
        description={hint}
        disabled={isDisabled}
        lookup={networks}
        options={internal.map(({id = '', name}) => ({value: name || id, label: name || `(ID: ${id})`}))}
        fallback={selected?.name || selected?.id || ''}
      />
      <LookupField
        control={control}
        name="cloud.subnetID"
        label="IPv4 Subnet ID"
        description={subnetHint}
        disabled={isDisabled}
        lookup={subnets}
        options={subnetOptions(4)}
        fallback=""
      />
      {dualStack && (
        <>
          <LookupField
            control={control}
            name="cloud.ipv6SubnetID"
            label="IPv6 Subnet ID"
            description={subnetHint}
            disabled={isDisabled}
            lookup={subnets}
            options={subnetOptions(6)}
            fallback=""
          />
          <LookupField
            control={control}
            name="cloud.ipv6SubnetPool"
            label="IPv6 Subnet Pool"
            description={hint}
            disabled={isDisabled}
            lookup={pools}
            options={nameOptions(sortBy(pools.data, ({name}) => name))}
            fallback=""
          />
        </>
      )}
      <CheckField
        control={control}
        name="cloud.enableIngressHostname"
        label="Enable Ingress Hostname"
        description={'Enable the "enable-ingress-hostname" cloud provider option on the Openstack CCM.'}
      />
      {hasIngressHostname && (
        <TextField
          control={control}
          name="cloud.ingressHostnameSuffix"
          label="Ingress Hostname Suffix"
          description={
            <>
              Set a specific suffix for the hostnames used for the PROXY protocol workaround that is enabled by{' '}
              <code>EnableIngressHostname</code>. The suffix is set to <code>nip.io</code> by default.
            </>
          }
        />
      )}
      <LoadBalancerClasses />
    </>
  );
}

export const cluster = {
  schema: clusterSchema,
  presetSchema,
  defaults: clusterDefaults,
  Fields,
  toSpec: toClusterSpec,
  summary: spec => [
    ['Domain', spec.domain],
    ['Username', spec.username],
    ['Application Credential ID', spec.applicationCredentialID],
    ['Project', spec.project],
    ['Project ID', spec.projectID],
    ['Network Name', spec.network],
    ['Security Groups', spec.securityGroups],
    ['Floating IP Pool', spec.floatingIPPool],
    ['IPv4 Subnet ID', spec.subnetID],
    ['IPv6 Subnet ID', spec.ipv6SubnetID],
    ['IPv6 Subnet Pool', spec.ipv6SubnetPool],
    ['Enable Ingress Hostname', spec.enableIngressHostname],
    ['Ingress Hostname Suffix', spec.ingressHostnameSuffix],
    ['LoadBalancer Classes', spec.loadBalancerClasses?.map(({name = ''}) => name)],
  ],
} satisfies ProviderForm<ClusterValues, object, OpenstackCloudSpec>['cluster'];
