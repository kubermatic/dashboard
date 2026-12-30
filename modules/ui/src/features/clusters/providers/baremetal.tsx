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
import {useFormContext, useWatch} from 'react-hook-form';
import {z} from 'zod';
import {listTinkerbellImages, type TinkerbellImagesList} from '@/api/generated';
import {TextField} from '@/components/form-fields';
import {required} from '@/lib/validation';
import type {OperatingSystem} from '../nodes/form';
import {useCloud, useLookup} from './cloud';
import {FieldGroup, useImageOfSystem} from './form-parts';
import {LookupField} from './lookup-field';
import {defineProvider} from './types';

const clusterSchema = z.object({kubeconfig: required});
const nodeSchema = z.object({osImageUrl: required, hardwareName: required, hardwareNamespace: required});

type ClusterValues = z.infer<typeof clusterSchema>;
type NodeValues = z.infer<typeof nodeSchema>;

/** An image has to be selected for each system, the datacenter has no default. */
const NO_DEFAULTS = {};

function ClusterFields(): ReactNode {
  const {control} = useFormContext<{cloud: ClusterValues}>();
  const {preset} = useCloud();
  return (
    <TextField
      control={control}
      name="cloud.kubeconfig"
      label="Kubeconfig"
      description="Base64 encoded YAML or JSON."
      multiline
      required={!preset}
      disabled={!!preset}
    />
  );
}

function NodeFields(): ReactNode {
  const {control} = useFormContext<{nodes: {os: OperatingSystem | ''; cloud: NodeValues}}>();
  const os = useWatch({control, name: 'nodes.os'});
  // The images belong to the datacenter, also for an existing cluster.
  const dc = useCloud().datacenter.metadata?.name;
  const images = useLookup<TinkerbellImagesList>(
    ['baremetal', 'images', dc],
    dc ? options => listTinkerbellImages({path: {dc}, ...options}) : undefined,
  );
  useImageOfSystem('nodes.cloud.osImageUrl', NO_DEFAULTS);

  return (
    <>
      <LookupField
        control={control}
        name="nodes.cloud.osImageUrl"
        label="Operating System Image"
        required
        lookup={images}
        options={Object.entries(images.data?.standard?.operatingSystems?.[os] ?? {}).map(([version, url]) => ({
          value: url,
          label: `${version} - ${url}`,
        }))}
        fallback=""
      />
      <FieldGroup
        title="Hardware Settings"
        description="Reference to the hardware object (baremetal server reference) in the Tinkerbell cluster."
      >
        <TextField control={control} name="nodes.cloud.hardwareName" label="Hardware Reference Name" required />
        <TextField
          control={control}
          name="nodes.cloud.hardwareNamespace"
          label="Hardware Reference Namespace"
          required
        />
      </FieldGroup>
    </>
  );
}

export const baremetal = defineProvider<'baremetal', ClusterValues, NodeValues>({
  cluster: {
    schema: clusterSchema,
    defaults: {kubeconfig: ''},
    Fields: ClusterFields,
    toSpec: ({kubeconfig}) => ({tinkerbell: {kubeconfig}}),
  },
  nodes: {
    schema: nodeSchema,
    defaults: spec => ({
      osImageUrl: spec?.tinkerbell?.osImageUrl ?? '',
      hardwareName: spec?.tinkerbell?.hardwareRef?.Name ?? '',
      hardwareNamespace: spec?.tinkerbell?.hardwareRef?.Namespace ?? '',
    }),
    Fields: NodeFields,
    toSpec: ({osImageUrl, hardwareName, hardwareNamespace}) => ({
      tinkerbell: {osImageUrl, hardwareRef: {Name: hardwareName, Namespace: hardwareNamespace}},
    }),
    summary: ({tinkerbell}) => [
      ['Hardware Name', tinkerbell?.hardwareRef?.Name],
      ['Hardware Namespace', tinkerbell?.hardwareRef?.Namespace],
      ['Operating System Image', tinkerbell?.osImageUrl],
    ],
    // The quota does not count physical machines.
    useQuotaPayload: () => undefined,
  },
});
