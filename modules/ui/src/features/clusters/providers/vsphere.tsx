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

import {Button, Field, MultiCombobox} from '@kubermatic/ui-kit';
import {Plus, Trash2} from '@kubermatic/ui-kit/icons';
import {useEffect, type ReactNode} from 'react';
import {useController, useFieldArray, useFormContext, useWatch} from 'react-hook-form';
import {z} from 'zod';
import {
  listProjectVSphereDatastores,
  listProjectVSphereFolders,
  listProjectVSphereNetworks,
  listProjectVSphereTagCategories,
  listProjectVSphereTagsForTagCategories,
  listProjectVSphereVmGroups,
  listVSphereTagCategoriesNoCredentials,
  listVSphereTagsForTagCategoryNoCredentials,
  listVSphereVmGroupsNoCredentials,
  type VSphereCloudSpec,
  type VSphereDatastoreList,
  type VSphereFolder,
  type VSphereNetwork,
  type VSphereNodeSpec,
  type VSphereTagCategory,
  type VSphereVmGroup,
} from '@/api/generated';
import {RowAction} from '@/components/action-button';
import {CheckField, NumberField, TagsField, TextField} from '@/components/form-fields';
import {required, resourceName} from '@/lib/validation';
import {sortBy, useCloud, useProviderOptions} from './cloud';
import {atLeast, FieldGroup, nameOptions, useImageOfSystem} from './form-parts';
import {LookupField, SuggestField} from './lookup-field';
import {defineProvider} from './types';

/** Tags of machines. The generated type is the one of clusters, which has several tags in one category. */
interface MachineTag {
  categoryID?: string;
  name?: string;
}

const clusterFields = z.object({
  username: z.string(),
  password: z.string(),
  dedicated: z.boolean(),
  infraUsername: z.string(),
  infraPassword: z.string(),
  networks: z.array(z.string()),
  folder: z.string(),
  basePath: z.string(),
  datastore: z.string(),
  datastoreCluster: z.string(),
  resourcePool: z.string(),
  tagCategory: z.string(),
  tags: z.array(z.string()),
});
type ClusterValues = z.infer<typeof clusterFields>;

const tagName = resourceName('Tags');

const presetSchema = clusterFields.superRefine(({tagCategory, tags}, context) => {
  if (tagCategory) {
    const invalid = tags.map(tag => tagName.safeParse(tag).error?.issues[0]?.message).find(Boolean);
    const message = tags.length === 0 ? 'Required' : invalid;
    if (message) {
      context.addIssue({code: 'custom', path: ['tags'], message});
    }
  }
});

const clusterSchema = presetSchema.superRefine((values, context) => {
  const names = ['username', 'password', ...(values.dedicated ? ['infraUsername', 'infraPassword'] : [])];
  for (const name of names as (keyof ClusterValues)[]) {
    if (!values[name]) {
      context.addIssue({code: 'custom', path: [name], message: 'Required'});
    }
  }
});

const nodeSchema = z.object({
  cpus: atLeast(1),
  memory: atLeast(512),
  template: required,
  diskSizeGB: atLeast(1),
  vmGroup: z.string(),
  vmAntiAffinity: z.boolean(),
  tags: z.array(z.object({categoryID: required, name: required})).superRefine((tags, context) => {
    tags.forEach(({categoryID, name}, index) => {
      if (name && tags.findIndex(tag => tag.categoryID === categoryID && tag.name === name) < index) {
        context.addIssue({code: 'custom', path: [index, 'name'], message: 'Tag is not unique.'});
      }
    });
  }),
  /** Machines of a new cluster get the tags of the cluster, except for the removed ones. */
  inheritTags: z.boolean(),
  removedTags: z.array(z.string()),
});
type NodeValues = z.infer<typeof nodeSchema>;

function useAccess() {
  const {spec, datacenter} = useCloud<VSphereCloudSpec>();
  const {username, password} = spec.infraManagementUser ?? spec;
  return {
    credentials: {Username: username, Password: password},
    headers: {DatacenterName: datacenter.metadata?.name},
  };
}

const useTagCategories = () =>
  useProviderOptions<VSphereTagCategory[]>('vsphere-tag-categories', {
    ...useAccess(),
    project: listProjectVSphereTagCategories,
    cluster: listVSphereTagCategoriesNoCredentials,
  });

const useTags = (category: string) =>
  useProviderOptions<MachineTag[]>(`vsphere-tags-${category}`, {
    ...useAccess(),
    enabled: !!category,
    project: ({path, ...options}) =>
      listProjectVSphereTagsForTagCategories({path: {...path, tag_category: category}, ...options}),
    cluster: ({path, ...options}) =>
      listVSphereTagsForTagCategoryNoCredentials({path: {...path, tag_category: category}, ...options}),
  });

const categoryOptions = (categories?: VSphereTagCategory[]) =>
  (categories ?? []).map(({id = '', name = ''}) => ({value: id, label: name}));

function ClusterFields(): ReactNode {
  const {control} = useFormContext<{cloud: ClusterValues}>();
  const {preset} = useCloud();
  const [dedicated, folder, basePath, datastore, datastoreCluster] = useWatch({
    control,
    name: ['cloud.dedicated', 'cloud.folder', 'cloud.basePath', 'cloud.datastore', 'cloud.datastoreCluster'],
  });
  const access = useAccess();
  // A preset contains these settings.
  const source = {...access, enabled: !preset};
  const networks = useProviderOptions<VSphereNetwork[]>('vsphere-networks', {
    ...source,
    project: listProjectVSphereNetworks,
  });
  const folders = useProviderOptions<VSphereFolder[]>('vsphere-folders', {
    ...source,
    project: listProjectVSphereFolders,
  });
  const datastores = useProviderOptions<VSphereDatastoreList>('vsphere-datastores', {
    ...source,
    project: listProjectVSphereDatastores,
  });
  const hint =
    preset || (access.credentials.Username && access.credentials.Password)
      ? ''
      : 'Please enter your credentials first.';
  const common = {control, disabled: !!preset};

  const credentials = (
    <>
      <TextField {...common} name="cloud.username" label="Username" required={!preset} />
      <TextField {...common} name="cloud.password" label="Password" secret required={!preset} />
    </>
  );
  return (
    <>
      {dedicated ? <FieldGroup title="Credentials for CCM and CSI drivers">{credentials}</FieldGroup> : credentials}
      <CheckField
        {...common}
        name="cloud.dedicated"
        label="Use dedicated credentials to provision vSphere resources"
        description="These credentials will be used for managing and provisioning resources on vSphere including VMs, tags, folders, networks etc. For cloud provider functionality i.e. external CCM and CSI drivers, the credentials specified in the section above will be used."
      />
      {dedicated && (
        <FieldGroup title="Credentials for provisioning vSphere resources">
          <TextField
            {...common}
            name="cloud.infraUsername"
            label="Infrastructure Management Username"
            required={!preset}
          />
          <TextField
            {...common}
            name="cloud.infraPassword"
            label="Infrastructure Management Password"
            secret
            required={!preset}
          />
        </FieldGroup>
      )}
      <LookupField
        {...common}
        name="cloud.networks"
        label="Networks"
        description={hint}
        multiple
        lookup={networks}
        options={sortBy(networks.data, ({name}) => name).map(({absolutePath = '', relativePath = '', type}) => ({
          value: absolutePath,
          label: relativePath,
          group: type,
        }))}
        fallback=""
      />
      <LookupField
        {...common}
        name="cloud.folder"
        label="Folder"
        description={
          hint ||
          'Folder is used to group the provisioned virtual machines. It is mutually exclusive with Base Folder Path field.'
        }
        disabled={!!preset || !!basePath}
        lookup={folders}
        options={(folders.data ?? []).map(({path = ''}) => ({value: path, label: path}))}
        fallback=""
      />
      <TextField
        {...common}
        name="cloud.basePath"
        label="Base Folder Path"
        description="Base folder path configures a vCenter folder path where KKP will create an individual cluster folder. If the value is a relative path, it’s appended to root path (results in /<root path>/<base path>/<cluster folder to be created>). If it’s an absolute path it ignores the root path (/<base path>/<cluster folder to be created>)."
        disabled={!!preset || !!folder}
      />
      <SuggestField
        {...common}
        name="cloud.datastore"
        label="Datastore"
        description={`Datastore to be used for storing virtual machines and as a default for dynamic volume provisioning. It is mutually exclusive with Datastore Cluster field.${hint && ' Enter your credentials to load autocompletions.'}`}
        disabled={!!preset || !!datastoreCluster}
        lookup={datastores}
        options={sortBy(datastores.data?.datastores, name => name)}
      />
      <TextField
        {...common}
        name="cloud.datastoreCluster"
        label="Datastore Cluster"
        description="DatastoreCluster to be used for storing virtual machines. It is mutually exclusive with Datastore field."
        disabled={!!preset || !!datastore}
      />
      <TextField {...common} name="cloud.resourcePool" label="Resource Pool" />
      <ClusterTags hint={hint} />
    </>
  );
}

function ClusterTags({hint}: {hint: string}): ReactNode {
  const {control} = useFormContext<{cloud: ClusterValues}>();
  const category = useWatch({control, name: 'cloud.tagCategory'});
  const categories = useTagCategories();
  const tags = useTags(category);
  const existing = sortBy(tags.data, ({name}) => name).map(({name}) => name);
  return (
    <FieldGroup
      title="Cluster Tags"
      description="Cluster tags are used to create tags against pre-existing tag category at the cluster level. These tags can then be attached to the machine deployments. These tags are automatically attached to vSphere folders created by KKP."
    >
      <LookupField
        control={control}
        name="cloud.tagCategory"
        label="Tag Category"
        description={hint}
        lookup={categories}
        options={categoryOptions(sortBy(categories.data, ({name}) => name))}
        fallback=""
      />
      {category && (
        <TagsField
          control={control}
          name="cloud.tags"
          label="Tags"
          description={existing.length > 0 ? `Existing tags of this category: ${existing.join(', ')}` : undefined}
          required
        />
      )}
    </FieldGroup>
  );
}

function NodeFields(): ReactNode {
  const {control, setValue} = useFormContext<{nodes: {cloud: NodeValues}}>();
  const {clusterId, datacenter} = useCloud();
  const groups = useProviderOptions<VSphereVmGroup[]>('vsphere-vm-groups', {
    ...useAccess(),
    project: listProjectVSphereVmGroups,
    cluster: listVSphereVmGroupsNoCredentials,
  });
  useImageOfSystem('nodes.cloud.template', datacenter.spec?.vsphere?.templates);
  useEffect(() => {
    if (clusterId) {
      setValue('nodes.cloud.inheritTags', false);
    }
  }, [clusterId, setValue]);

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <NumberField control={control} name="nodes.cloud.cpus" label="Number of CPUs" min={1} integer required />
        <NumberField control={control} name="nodes.cloud.memory" label="Memory in MB" min={512} integer required />
      </div>
      <TextField control={control} name="nodes.cloud.template" label="VM Template" required />
      <NumberField control={control} name="nodes.cloud.diskSizeGB" label="Disk Size in GB" min={1} integer required />
      <LookupField
        control={control}
        name="nodes.cloud.vmGroup"
        label="VM Group"
        lookup={groups}
        options={nameOptions(groups.data)}
        fallback=""
      />
      <CheckField
        control={control}
        name="nodes.cloud.vmAntiAffinity"
        label="VM Anti Affinity"
        description="Automatically create anti affinity rules for machines."
      />
      <MachineTags />
    </>
  );
}

function MachineTags(): ReactNode {
  const {control, setValue} = useFormContext<{nodes: {cloud: NodeValues}}>();
  const {fields, append, remove} = useFieldArray({control, name: 'nodes.cloud.tags'});
  const categories = useTagCategories();
  return (
    <FieldGroup
      title="Provider Tags"
      description="Provider tags are pre-existing tags against tag categories that will be attached to the machine deployments. Machine controller will only attach/detach these tags."
    >
      <InheritedTags />
      {fields.map((field, index) => (
        <div key={field.id} className="flex items-end gap-2">
          <div className="grid min-w-0 grow gap-2 sm:grid-cols-2">
            <LookupField
              control={control}
              name={`nodes.cloud.tags.${index}.categoryID`}
              label="Category"
              required
              lookup={categories}
              options={categoryOptions(categories.data)}
              fallback=""
              onSelect={() => setValue(`nodes.cloud.tags.${index}.name`, '', {shouldDirty: true})}
            />
            <TagName index={index} />
          </div>
          <RowAction label="Delete tag" icon={<Trash2 />} allowed onClick={() => remove(index)} />
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="self-start"
        onClick={() => append({categoryID: '', name: ''})}
      >
        <Plus />
        Add Tag
      </Button>
    </FieldGroup>
  );
}

/** The tags of a new cluster. They can be left out for its first machines. */
function InheritedTags(): ReactNode {
  const {control} = useFormContext<{nodes: {cloud: NodeValues}}>();
  const inherited = useWatch({control, name: 'nodes.cloud.inheritTags'});
  const {field} = useController({control, name: 'nodes.cloud.removedTags'});
  const tags = useCloud<VSphereCloudSpec>().spec.tags?.tags ?? [];
  if (!inherited || tags.length === 0) {
    return null;
  }
  return (
    <Field
      label="Cluster Tags"
      description="Tags specified at the cluster level will be created and managed by KKP. These tags will be attached to the machine deployments."
    >
      <MultiCombobox
        options={tags}
        value={tags.filter(tag => !field.value.includes(tag))}
        onValueChange={selected => field.onChange(tags.filter(tag => !selected.includes(tag)))}
      />
    </Field>
  );
}

function TagName({index}: {index: number}): ReactNode {
  const {control} = useFormContext<{nodes: {cloud: NodeValues}}>();
  const category = useWatch({control, name: `nodes.cloud.tags.${index}.categoryID`});
  const tags = useTags(category);
  return (
    <LookupField
      control={control}
      name={`nodes.cloud.tags.${index}.name`}
      label="Tag"
      required
      disabled={!category}
      lookup={tags}
      options={nameOptions(tags.data)}
      fallback=""
    />
  );
}

export const vsphere = defineProvider<'vsphere', ClusterValues, NodeValues>({
  cluster: {
    schema: clusterSchema,
    presetSchema,
    defaults: {
      username: '',
      password: '',
      dedicated: false,
      infraUsername: '',
      infraPassword: '',
      networks: [],
      folder: '',
      basePath: '',
      datastore: '',
      datastoreCluster: '',
      resourcePool: '',
      tagCategory: '',
      tags: [],
    },
    Fields: ClusterFields,
    toSpec: ({dedicated, infraUsername, infraPassword, tagCategory, tags, ...values}) => ({
      ...values,
      ...(dedicated && {infraManagementUser: {username: infraUsername, password: infraPassword}}),
      ...(tagCategory && {tags: {categoryID: tagCategory, tags}}),
    }),
    summary: spec => [
      ['Username', spec.username],
      ['Infrastructure Management Username', spec.infraManagementUser?.username],
      ['Networks', spec.networks],
      ['Folder', spec.folder],
      ['Base Folder Path', spec.basePath],
      ['Datastore', spec.datastore],
      ['Datastore Cluster', spec.datastoreCluster],
      ['Resource Pool', spec.resourcePool],
    ],
  },
  nodes: {
    schema: nodeSchema,
    defaults: spec => ({
      cpus: spec?.cpus ?? 2,
      memory: spec?.memory ?? 4096,
      template: spec?.template ?? '',
      // Existing machines may have none. A default would replace them, so the user has to enter a size.
      diskSizeGB: (spec ? spec.diskSizeGB : 10) as number,
      vmGroup: spec?.vmGroup ?? '',
      vmAntiAffinity: !!spec?.vmAntiAffinity,
      tags: ((spec?.tags ?? []) as MachineTag[]).map(({categoryID = '', name = ''}) => ({categoryID, name})),
      inheritTags: !spec,
      removedTags: [],
    }),
    Fields: NodeFields,
    toSpec: ({tags, inheritTags, removedTags, vmGroup, ...values}, cloud) => {
      const {categoryID, tags: names = []} = (inheritTags && (cloud as VSphereCloudSpec).tags) || {};
      const inherited = names.filter(name => !removedTags.includes(name)).map(name => ({categoryID, name}));
      return {
        ...values,
        ...(vmGroup && {vmGroup}),
        tags: [...inherited, ...tags] satisfies MachineTag[] as VSphereNodeSpec['tags'],
      };
    },
    summary: spec => [
      ['CPUs', spec.cpus],
      ['Memory', spec.memory && `${spec.memory} MB`],
      ['Disk Size', spec.diskSizeGB && `${spec.diskSizeGB} GB`],
      ['Template', spec.template],
      ['VM Group', spec.vmGroup],
      ['VM Anti Affinity', !!spec.vmAntiAffinity],
      ['Provider Tags', ((spec.tags ?? []) as MachineTag[]).map(({name = ''}) => name)],
    ],
    useQuotaPayload: ({template, cpus, memory, diskSizeGB}) => ({
      vSphereNodeSpec: {template, cpus, memory, diskSizeGB},
    }),
  },
});
