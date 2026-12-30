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

import type {ReactNode} from 'react';
import {useFormContext} from 'react-hook-form';
import {z} from 'zod';
import type {KubevirtCloudSpec} from '@/api/generated';
import {TextField} from '@/components/form-fields';
import {required} from '@/lib/validation';
import {useCloud} from '../cloud';
import {LookupField} from '../lookup-field';
import type {ProviderForm} from '../types';
import {useVpcs} from './lookups';

const schema = z.object({kubeconfig: required, vpcName: z.string()});
type Values = z.infer<typeof schema>;

function Fields(): ReactNode {
  const {control} = useFormContext<{cloud: Values}>();
  const {preset, spec} = useCloud<KubevirtCloudSpec>();
  const vpcs = useVpcs();
  return (
    <>
      <TextField
        control={control}
        name="cloud.kubeconfig"
        label="Kubeconfig"
        description="Base64 encoded YAML or JSON."
        multiline
        required={!preset}
        disabled={!!preset}
      />
      <LookupField
        control={control}
        name="cloud.vpcName"
        label="VPC"
        description={
          preset || spec.kubeconfig
            ? 'When specified, this VPC will be used for the cluster. If not specified, the default VPC will be used.'
            : 'Please enter your credentials first.'
        }
        disabled={!!preset}
        lookup={vpcs}
        options={(vpcs.data ?? []).map(({name = ''}) => ({value: name, label: name}))}
        fallback=""
      />
    </>
  );
}

export const cluster = {
  schema,
  defaults: {kubeconfig: '', vpcName: ''},
  Fields,
  toSpec: ({kubeconfig, vpcName}) => ({kubeconfig, vpcName}),
  summary: ({vpcName}) => [['VPC', vpcName]],
} satisfies ProviderForm<Values, object, KubevirtCloudSpec>['cluster'];
