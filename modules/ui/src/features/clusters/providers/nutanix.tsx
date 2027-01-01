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

import {Button} from '@kubermatic/ui-kit';
import {Plus, Trash2} from '@kubermatic/ui-kit/icons';
import type {ReactNode} from 'react';
import {useFieldArray, useFormContext, useWatch} from 'react-hook-form';
import {z} from 'zod';
import {
  listNutanixCategoriesNoCredentials,
  listNutanixCategoryValuesNoCredentials,
  listNutanixSubnetsNoCredentials,
  listProjectNutanixCategories,
  listProjectNutanixCategoryValues,
  listProjectNutanixClusters,
  listProjectNutanixProjects,
  listProjectNutanixSubnets,
  type NutanixCategory,
  type NutanixCategoryValue,
  type NutanixCloudSpec,
  type NutanixCluster,
  type NutanixProject,
  type NutanixSubnet,
} from '@/api/generated';
import {RowAction} from '@/components/action-button';
import {CheckField, NumberField, SelectField, TextField, toOptions} from '@/components/form-fields';
import {required} from '@/lib/validation';
import {sortBy, useCloud, useProviderOptions} from './cloud';
import {atLeast, FieldGroup, nameOptions, useImageOfSystem} from './form-parts';
import {LookupField} from './lookup-field';
import {defineProvider} from './types';

const clusterSchema = z.object({
  username: required,
  password: required,
  proxyURL: z.string(),
  clusterName: required,
  projectName: z.string(),
  csiUsername: required,
  csiPassword: required,
  csiEndpoint: required,
  csiPort: z.number().int().min(0).max(65535).nullable(),
  storageContainer: z.string(),
  fstype: z.string(),
});

const nodeSchema = z.object({
  imageName: required,
  subnetName: required,
  cpus: atLeast(1),
  cpuCores: atLeast(1),
  cpuPassthrough: z.boolean(),
  memoryMB: atLeast(1),
  diskSize: atLeast(1),
  categories: z.array(z.object({name: required, value: required})),
});

type ClusterValues = z.infer<typeof clusterSchema>;
type NodeValues = z.infer<typeof nodeSchema>;

function useCredentials() {
  const {spec} = useCloud<NutanixCloudSpec>();
  return {
    credentials: {NutanixUsername: spec.username, NutanixPassword: spec.password},
    headers: {NutanixProxyURL: spec.proxyURL},
  };
}

function ClusterFields(): ReactNode {
  const {control} = useFormContext<{cloud: ClusterValues}>();
  const {preset, spec} = useCloud<NutanixCloudSpec>();
  const access = {...useCredentials(), enabled: !preset};
  const clusters = useProviderOptions<NutanixCluster[]>('nutanix-clusters', {
    ...access,
    project: listProjectNutanixClusters,
  });
  const projects = useProviderOptions<NutanixProject[]>('nutanix-projects', {
    ...access,
    project: listProjectNutanixProjects,
  });
  const hint = preset || (spec.username && spec.password) ? undefined : 'Please enter your credentials first.';
  const common = {control, required: !preset, disabled: !!preset};
  return (
    <>
      <TextField {...common} name="cloud.username" label="Username" />
      <TextField {...common} name="cloud.password" label="Password" secret />
      <TextField {...common} name="cloud.proxyURL" label="Proxy URL" required={false} />
      <LookupField
        {...common}
        name="cloud.clusterName"
        label="Cluster"
        description={hint}
        lookup={clusters}
        options={nameOptions(sortBy(clusters.data, ({name}) => name))}
        fallback=""
      />
      <LookupField
        {...common}
        name="cloud.projectName"
        label="Project"
        description={hint}
        required={false}
        lookup={projects}
        options={nameOptions(sortBy(projects.data, ({name}) => name))}
        fallback=""
      />
      <FieldGroup title="Prism Element Settings">
        <TextField {...common} name="cloud.csiUsername" label="Prism Element Username" />
        <TextField {...common} name="cloud.csiPassword" label="Prism Element Password" secret />
        <TextField {...common} name="cloud.csiEndpoint" label="Endpoint" />
        <NumberField
          {...common}
          name="cloud.csiPort"
          label="Port"
          description="Leave empty to use the default value. Check the documentation for more information."
          required={false}
          min={0}
          max={65535}
          integer
        />
      </FieldGroup>
      {/* A preset does not contain them. */}
      <FieldGroup title="Prism Element Storage Class Settings">
        <TextField
          control={control}
          name="cloud.storageContainer"
          label="Storage Container"
          description="Leave empty to use SelfServiceContainer."
        />
        <SelectField
          control={control}
          name="cloud.fstype"
          label="Fstype"
          description="Leave empty to use xfs."
          options={toOptions(['xfs', 'ext4'])}
          clearable
        />
      </FieldGroup>
    </>
  );
}

function NodeFields(): ReactNode {
  const {control} = useFormContext<{nodes: {cloud: NodeValues}}>();
  const {spec, datacenter} = useCloud<NutanixCloudSpec>();
  const {credentials, headers} = useCredentials();
  const subnets = useProviderOptions<NutanixSubnet[]>('nutanix-subnets', {
    credentials: {...credentials, NutanixCluster: spec.clusterName},
    headers: {...headers, NutanixProject: spec.projectName},
    // The generated type demands the cluster also with a preset.
    project: options =>
      listProjectNutanixSubnets(options as unknown as Parameters<typeof listProjectNutanixSubnets>[0]),
    cluster: listNutanixSubnetsNoCredentials,
  });
  useImageOfSystem('nodes.cloud.imageName', datacenter.spec?.nutanix?.images);

  return (
    <>
      <TextField control={control} name="nodes.cloud.imageName" label="Image Name" required />
      <LookupField
        control={control}
        name="nodes.cloud.subnetName"
        label="Subnet"
        required
        lookup={subnets}
        options={(subnets.data ?? []).map(({name = '', type}) => ({value: name, label: `${name} (${type})`}))}
        fallback={subnets.data?.[0]?.name}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <NumberField control={control} name="nodes.cloud.cpus" label="CPUs" min={1} integer required />
        <NumberField control={control} name="nodes.cloud.cpuCores" label="Cores per CPU" min={1} integer required />
        <NumberField control={control} name="nodes.cloud.memoryMB" label="Memory (MB)" min={1} integer required />
        <NumberField control={control} name="nodes.cloud.diskSize" label="Disk Size (GB)" min={1} integer required />
      </div>
      <CheckField control={control} name="nodes.cloud.cpuPassthrough" label="CPU Passthrough" />
      <Categories />
    </>
  );
}

function Categories(): ReactNode {
  const {control, setValue} = useFormContext<{nodes: {cloud: NodeValues}}>();
  const {fields, append, remove} = useFieldArray({control, name: 'nodes.cloud.categories'});
  const selected = useWatch({control, name: 'nodes.cloud.categories'}).map(({name}) => name);
  const categories = useProviderOptions<NutanixCategory[]>('nutanix-categories', {
    ...useCredentials(),
    project: listProjectNutanixCategories,
    cluster: listNutanixCategoriesNoCredentials,
  });
  return (
    <FieldGroup title="Categories">
      {fields.map((field, index) => (
        <div key={field.id} className="flex items-end gap-2">
          <div className="grid min-w-0 grow gap-2 sm:grid-cols-2">
            <LookupField
              control={control}
              name={`nodes.cloud.categories.${index}.name`}
              label="Category"
              required
              lookup={categories}
              options={nameOptions(categories.data).filter(
                ({value}) => value === selected[index] || !selected.includes(value),
              )}
              fallback=""
              onSelect={() => setValue(`nodes.cloud.categories.${index}.value`, '', {shouldDirty: true})}
            />
            <CategoryValue index={index} category={selected[index] ?? ''} />
          </div>
          <RowAction label="Delete category" icon={<Trash2 />} allowed onClick={() => remove(index)} />
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="self-start"
        onClick={() => append({name: '', value: ''})}
      >
        <Plus />
        Add Category
      </Button>
    </FieldGroup>
  );
}

function CategoryValue({index, category}: {index: number; category: string}): ReactNode {
  const {control} = useFormContext<{nodes: {cloud: NodeValues}}>();
  const values = useProviderOptions<NutanixCategoryValue[]>(`nutanix-category-values-${category}`, {
    ...useCredentials(),
    enabled: !!category,
    project: ({path, ...options}) => listProjectNutanixCategoryValues({path: {...path, category}, ...options}),
    cluster: ({path, ...options}) => listNutanixCategoryValuesNoCredentials({path: {...path, category}, ...options}),
  });
  return (
    <LookupField
      control={control}
      name={`nodes.cloud.categories.${index}.value`}
      label="Value"
      required
      disabled={!category}
      lookup={values}
      options={(values.data ?? []).map(({value = ''}) => ({value, label: value}))}
      fallback=""
    />
  );
}

const toNodeSpec = ({categories, ...values}: NodeValues) => ({
  ...values,
  ...(categories.length > 0 && {categories: Object.fromEntries(categories.map(({name, value}) => [name, value]))}),
});

export const nutanix = defineProvider<'nutanix', ClusterValues, NodeValues>({
  cluster: {
    schema: clusterSchema,
    defaults: {
      username: '',
      password: '',
      proxyURL: '',
      clusterName: '',
      projectName: '',
      csiUsername: '',
      csiPassword: '',
      csiEndpoint: '',
      csiPort: null,
      storageContainer: '',
      fstype: '',
    },
    Fields: ClusterFields,
    toSpec: ({csiUsername, csiPassword, csiEndpoint, csiPort, storageContainer, fstype, ...values}) => ({
      ...values,
      csi: {
        username: csiUsername,
        password: csiPassword,
        endpoint: csiEndpoint,
        port: csiPort ?? undefined,
        storageContainer,
        fstype,
      },
    }),
    summary: ({username, proxyURL, clusterName, projectName, csi}) => [
      ['Username', username],
      ['Proxy URL', proxyURL],
      ['Cluster Name', clusterName],
      ['Project Name', projectName],
      ['Prism Element Username', csi?.username],
      ['Prism Element Endpoint', csi?.endpoint],
      ['Prism Element Port', csi?.port],
      ['Prism Element Storage Container', csi?.storageContainer],
      ['Prism Element Storage Fstype', csi?.fstype],
    ],
  },
  nodes: {
    schema: nodeSchema,
    defaults: spec => ({
      imageName: spec?.imageName ?? '',
      subnetName: spec?.subnetName ?? '',
      cpus: spec?.cpus ?? 2,
      cpuCores: spec?.cpuCores ?? 1,
      cpuPassthrough: !!spec?.cpuPassthrough,
      memoryMB: spec?.memoryMB ?? 2048,
      diskSize: spec?.diskSize ?? 20,
      categories: Object.entries(spec?.categories ?? {}).map(([name, value]) => ({name, value})),
    }),
    Fields: NodeFields,
    toSpec: toNodeSpec,
    summary: ({imageName, subnetName, cpus, cpuCores, memoryMB, diskSize, categories, cpuPassthrough}) => [
      ['Image Name', imageName],
      ['Subnet Name', subnetName],
      ['CPUs', cpus],
      ['Cores per CPU', cpuCores],
      ['Memory', memoryMB && `${memoryMB} MB`],
      ['Disk Size', diskSize && `${diskSize} GB`],
      ['Categories', Object.entries(categories ?? {}).map(([name, value]) => `${name}: ${value}`)],
      ['CPU Passthrough', cpuPassthrough || undefined],
    ],
    useQuotaPayload: values => ({nutanixNodeSpec: toNodeSpec(values)}),
  },
});
