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

import type {UseQueryResult} from '@tanstack/react-query';
import {
  listOpenstackAvailabilityZonesNoCredentialsV2,
  listOpenstackImagesNoCredentials,
  listOpenstackServerGroupsNoCredentials,
  listOpenstackSizesNoCredentialsV2,
  listProjectOpenstackAvailabilityZones,
  listProjectOpenstackImages,
  listProjectOpenstackMemberSubnets,
  listProjectOpenstackNetworks,
  listProjectOpenstackSecurityGroups,
  listProjectOpenstackServerGroups,
  listProjectOpenstackSizes,
  listProjectOpenstackSubnetPools,
  listProjectOpenstackSubnets,
  listProjectOpenstackTenants,
  type OpenstackAvailabilityZone,
  type OpenstackCloudSpec,
  type OpenstackImage,
  type OpenstackNetwork,
  type OpenstackSecurityGroup,
  type OpenstackServerGroup,
  type OpenstackSize,
  type OpenstackSubnet,
  type OpenstackSubnetPool,
  type OpenstackTenant,
} from '@/api/generated';
import {useCloud, useProviderOptions} from '../cloud';

function useAccess() {
  const {clusterId, datacenter, preset, spec} = useCloud<OpenstackCloudSpec>();
  const {applicationCredentialID, applicationCredentialSecret, domain, username, password, project, projectID} = spec;
  const headers = {DatacenterName: datacenter.metadata?.name};
  if (applicationCredentialID || applicationCredentialSecret) {
    const credentials: Record<string, string | undefined> = {
      ApplicationCredentialID: applicationCredentialID,
      ApplicationCredentialSecret: applicationCredentialSecret,
    };
    return {credentials, headers, enabled: true};
  }
  return {
    credentials: {Domain: domain, Username: username, Password: password} as Record<string, string | undefined>,
    headers: {...headers, OpenstackProject: project, OpenstackProjectID: projectID},
    // The API knows the project of a preset and of an existing cluster.
    enabled: !!preset || !!clusterId || !!project || !!projectID,
  };
}

/** Whether there is a preset or everything that is needed to log in, including the project. */
export function useHasCredentials(): boolean {
  const {preset} = useCloud();
  const {credentials, enabled} = useAccess();
  return !!preset || (enabled && Object.values(credentials).every(Boolean));
}

/** The projects of a user. */
export function useTenants(): UseQueryResult<OpenstackTenant[]> {
  const {datacenter, preset, spec} = useCloud<OpenstackCloudSpec>();
  return useProviderOptions('openstack-tenants', {
    credentials: {Domain: spec.domain, Username: spec.username, Password: spec.password},
    headers: {DatacenterName: datacenter.metadata?.name},
    enabled: !preset,
    project: listProjectOpenstackTenants,
  });
}

export function useNetworks(isEnabled = true): UseQueryResult<OpenstackNetwork[]> {
  const access = useAccess();
  return useProviderOptions('openstack-networks', {
    ...access,
    enabled: access.enabled && isEnabled,
    project: listProjectOpenstackNetworks,
  });
}

export function useSecurityGroups(isEnabled: boolean): UseQueryResult<OpenstackSecurityGroup[]> {
  const access = useAccess();
  return useProviderOptions('openstack-securitygroups', {
    ...access,
    enabled: access.enabled && isEnabled,
    project: listProjectOpenstackSecurityGroups,
  });
}

/** `network` is the name or the ID. */
export function useSubnets(network = ''): UseQueryResult<OpenstackSubnet[]> {
  const access = useAccess();
  return useProviderOptions(`openstack-subnets-${network}`, {
    ...access,
    enabled: access.enabled && !!network,
    project: options => listProjectOpenstackSubnets({...options, query: {network_id: network}}),
  });
}

/** Subnets that members of a load balancer can be in. */
export function useMemberSubnets(network = ''): UseQueryResult<OpenstackSubnet[]> {
  const access = useAccess();
  return useProviderOptions(`openstack-membersubnets-${network}`, {
    ...access,
    enabled: access.enabled && !!network,
    project: options => listProjectOpenstackMemberSubnets({...options, query: {network_id: network}}),
  });
}

export function useIPv6SubnetPools(isEnabled: boolean): UseQueryResult<OpenstackSubnetPool[]> {
  const access = useAccess();
  return useProviderOptions('openstack-subnetpools', {
    ...access,
    enabled: access.enabled && isEnabled,
    project: options => listProjectOpenstackSubnetPools({...options, query: {ip_version: 6}}),
  });
}

export const useFlavors = (): UseQueryResult<OpenstackSize[]> =>
  useProviderOptions('openstack-sizes', {
    ...useAccess(),
    project: listProjectOpenstackSizes,
    cluster: listOpenstackSizesNoCredentialsV2,
  });

export const useServerGroups = (): UseQueryResult<OpenstackServerGroup[]> =>
  useProviderOptions('openstack-servergroups', {
    ...useAccess(),
    project: listProjectOpenstackServerGroups,
    cluster: listOpenstackServerGroupsNoCredentials,
  });

export const useAvailabilityZones = (): UseQueryResult<OpenstackAvailabilityZone[]> =>
  useProviderOptions('openstack-availabilityzones', {
    ...useAccess(),
    project: listProjectOpenstackAvailabilityZones,
    cluster: listOpenstackAvailabilityZonesNoCredentialsV2,
  });

/** Images of the project for an operating system. */
export function useImages(os: string, isEnabled: boolean): UseQueryResult<OpenstackImage[]> {
  const access = useAccess();
  return useProviderOptions(`openstack-images-${os}`, {
    ...access,
    enabled: access.enabled && isEnabled && !!os,
    project: options => listProjectOpenstackImages({...options, query: {os}}),
    cluster: options => listOpenstackImagesNoCredentials({...options, query: {os}}),
  });
}
