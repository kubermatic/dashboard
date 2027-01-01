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

import {z} from 'zod';
import type {OpenstackCloudSpec} from '@/api/generated';

const text = z.string();

const base = z.object({
  credentials: z.enum(['user', 'application']),
  domain: text,
  username: text,
  password: text,
  project: text,
  projectID: text,
  applicationCredentialID: text,
  applicationCredentialSecret: text,
  floatingIPPool: text,
  /** Hidden. The datacenter can demand a floating IP. */
  floatingIPRequired: z.boolean(),
  securityGroups: text,
  network: text,
  subnetID: text,
  ipv6SubnetID: text,
  ipv6SubnetPool: text,
  enableIngressHostname: z.boolean(),
  ingressHostnameSuffix: text,
  loadBalancerClasses: z.array(
    z.object({
      name: text,
      config: z.object({
        floatingNetworkID: text.optional(),
        floatingSubnetID: text.optional(),
        floatingSubnet: text.optional(),
        floatingSubnetTags: text.optional(),
        networkID: text.optional(),
        subnetID: text.optional(),
        memberSubnetID: text.optional(),
      }),
    }),
  ),
  /** Hidden. The preset whose settings were filled in. */
  appliedPreset: text,
});

export type ClusterValues = z.infer<typeof base>;
export type LoadBalancerClassValue = ClusterValues['loadBalancerClasses'][number];

function check(values: ClusterValues, context: z.RefinementCtx, ...fields: (keyof ClusterValues)[]): void {
  for (const field of values.floatingIPRequired ? [...fields, 'floatingIPPool'] : fields) {
    if (!values[field as keyof ClusterValues]) {
      context.addIssue({code: 'custom', path: [field], message: 'Required'});
    }
  }
}

export const clusterSchema = base.superRefine((values, context) => {
  if (values.credentials === 'application') {
    check(values, context, 'applicationCredentialID', 'applicationCredentialSecret');
  } else {
    const hasProject = values.project || values.projectID;
    check(
      values,
      context,
      'domain',
      'username',
      'password',
      ...(hasProject ? [] : (['project', 'projectID'] as const)),
    );
  }
});

/** The credentials come from the preset. */
export const presetSchema = base.superRefine((values, context) => check(values, context));

export const clusterDefaults: ClusterValues = {
  credentials: 'user',
  domain: '',
  username: '',
  password: '',
  project: '',
  projectID: '',
  applicationCredentialID: '',
  applicationCredentialSecret: '',
  floatingIPPool: '',
  floatingIPRequired: false,
  securityGroups: '',
  network: '',
  subnetID: '',
  ipv6SubnetID: '',
  ipv6SubnetPool: '',
  enableIngressHostname: false,
  ingressHostnameSuffix: '',
  loadBalancerClasses: [],
  appliedPreset: '',
};

export function toClusterSpec(values: ClusterValues): OpenstackCloudSpec {
  const {domain, username, password, project, projectID} = values;
  const {applicationCredentialID, applicationCredentialSecret} = values;
  const {floatingIPPool, securityGroups, network, subnetID, ipv6SubnetID, ipv6SubnetPool} = values;
  return {
    domain,
    ...(values.credentials === 'application'
      ? {applicationCredentialID, applicationCredentialSecret}
      : {username, password, project, projectID}),
    floatingIPPool,
    securityGroups,
    network,
    subnetID,
    ipv6SubnetID,
    ipv6SubnetPool,
    ...(values.enableIngressHostname && {
      enableIngressHostname: true,
      ingressHostnameSuffix: values.ingressHostnameSuffix,
    }),
    ...(values.loadBalancerClasses.length > 0 && {loadBalancerClasses: values.loadBalancerClasses}),
  };
}
