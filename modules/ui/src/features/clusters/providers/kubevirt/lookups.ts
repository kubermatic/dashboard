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
  listKubevirtImages,
  listKubeVirtInstancetypesNoCredentials,
  listKubeVirtPreferencesNoCredentials,
  listKubevirtStorageClassesNoCredentials,
  listKubeVirtSubnetsNoCredentials,
  listProjectKubeVirtInstancetypes,
  listProjectKubeVirtPreferences,
  listProjectKubeVirtStorageClasses,
  listProjectKubevirtSubnets,
  listProjectKubevirtVpcs,
  type KubevirtCloudSpec,
  type KubeVirtImagesList,
  type KubeVirtSubnet,
  type KubeVirtVpc,
  type StorageClass,
  type VirtualMachineInstancetypeList,
  type VirtualMachinePreferenceList,
} from '@/api/generated';
import {useCloud, useProviderOptions} from '../cloud';

function useAccess() {
  const {datacenter, spec} = useCloud<KubevirtCloudSpec>();
  return {credentials: {Kubeconfig: spec.kubeconfig}, headers: {DatacenterName: datacenter.metadata?.name}};
}

/** Only for new clusters without a preset, because a preset contains the VPC. */
export function useVpcs(): UseQueryResult<KubeVirtVpc[]> {
  const {preset} = useCloud();
  const {credentials} = useAccess();
  return useProviderOptions('kubevirt-vpcs', {credentials, enabled: !preset, project: listProjectKubevirtVpcs});
}

export const useInstancetypes = (): UseQueryResult<VirtualMachineInstancetypeList> =>
  useProviderOptions('kubevirt-instancetypes', {
    ...useAccess(),
    project: listProjectKubeVirtInstancetypes,
    cluster: listKubeVirtInstancetypesNoCredentials,
  });

export const usePreferences = (): UseQueryResult<VirtualMachinePreferenceList> =>
  useProviderOptions('kubevirt-preferences', {
    ...useAccess(),
    project: listProjectKubeVirtPreferences,
    cluster: listKubeVirtPreferencesNoCredentials,
  });

export const useStorageClasses = (): UseQueryResult<StorageClass[]> =>
  useProviderOptions('kubevirt-storageclasses', {
    ...useAccess(),
    project: listProjectKubeVirtStorageClasses,
    cluster: listKubevirtStorageClassesNoCredentials,
  });

/** The API leaves out subnets that cannot reach the storage class. */
export function useSubnets(storageClass: string): UseQueryResult<KubeVirtSubnet[]> {
  const {clusterId, preset, spec} = useCloud<KubevirtCloudSpec>();
  const {credentials, headers} = useAccess();
  return useProviderOptions(`kubevirt-subnets-${storageClass}`, {
    credentials,
    headers: {...headers, VPCName: spec.vpcName, StorageClassName: storageClass},
    enabled: !!clusterId || !!preset || !!spec.vpcName,
    project: listProjectKubevirtSubnets,
    cluster: options =>
      listKubeVirtSubnetsNoCredentials({
        ...options,
        query: storageClass ? {storageClassName: storageClass} : undefined,
      }),
  });
}

/** Images of the datacenter, with links by operating system and version. */
export const useOsImages = (): UseQueryResult<KubeVirtImagesList> =>
  useProviderOptions('kubevirt-images', {
    credentials: useAccess().credentials,
    project: listKubevirtImages,
    cluster: listKubevirtImages,
  });
