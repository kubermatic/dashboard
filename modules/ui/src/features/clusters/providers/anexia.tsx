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
import {useEffect, type ReactNode} from 'react';
import {useFieldArray, useFormContext, useWatch} from 'react-hook-form';
import {z} from 'zod';
import {
  listAnexiaDiskTypesNoCredentialsV2,
  listAnexiaTemplatesNoCredentialsV2,
  listAnexiaVlansNoCredentialsV2,
  listProjectAnexiaDiskTypes,
  listProjectAnexiaTemplates,
  listProjectAnexiaVlans,
  type AnexiaCloudSpec,
  type AnexiaNodeSpec,
  type AnexiaTemplate,
} from '@/api/generated';
import {NumberField, TextField} from '@/components/form-fields';
import {integer, required} from '@/lib/validation';
import {sortBy, useCloud, useProviderOptions} from './cloud';
import {SuggestField} from './lookup-field';
import {defineProvider} from './types';

const MIN_MEMORY = 2048;
const DEFAULT_DISK_SIZE = 20;

const clusterSchema = z.object({token: required});
const nodeSchema = z.object({
  cpus: integer(1),
  memory: integer(MIN_MEMORY),
  disks: z.array(z.object({size: integer(0), performanceType: z.string()})),
  /** A name or an ID. */
  template: required,
  isTemplateID: z.boolean(),
  vlanID: required,
});

type ClusterValues = z.infer<typeof clusterSchema>;
type NodeValues = z.infer<typeof nodeSchema>;

function ClusterFields(): ReactNode {
  const {control} = useFormContext<{cloud: ClusterValues}>();
  const {preset} = useCloud();
  return <TextField control={control} name="cloud.token" label="Token" secret required={!preset} disabled={!!preset} />;
}

function NodeFields(): ReactNode {
  const {control, setValue} = useFormContext<{nodes: {cloud: NodeValues}}>();
  const {fields: disks, append, remove} = useFieldArray({control, name: 'nodes.cloud.disks'});
  const {datacenter, spec} = useCloud<AnexiaCloudSpec>();
  const credentials = {Token: spec.token};
  const location = {Location: datacenter.spec?.anexia?.locationID};
  const byLocation = {credentials, headers: location, clusterHeaders: location, enabled: !!location.Location};

  const vlans = useProviderOptions<{id?: string}[]>('anexia vlans', {
    credentials,
    project: listProjectAnexiaVlans,
    cluster: listAnexiaVlansNoCredentialsV2,
  });
  const templates = useProviderOptions<AnexiaTemplate[]>('anexia templates', {
    ...byLocation,
    project: listProjectAnexiaTemplates,
    cluster: listAnexiaTemplatesNoCredentialsV2,
  });
  const diskTypes = useProviderOptions<{id?: string}[]>('anexia disk types', {
    ...byLocation,
    project: listProjectAnexiaDiskTypes,
    cluster: listAnexiaDiskTypesNoCredentialsV2,
  });
  const vlanIds = sortBy(vlans.data, ({id}) => id).map(({id = ''}) => id);
  const templateIds = sortBy(templates.data, ({id}) => id).map(({id = ''}) => id);
  const templateNames = sortBy(templates.data, ({name}) => name).map(({name = ''}) => name);

  // The request has separate fields for a name and an ID.
  const template = useWatch({control, name: 'nodes.cloud.template'});
  const isTemplateID = templates.data && templateIds.includes(template);
  useEffect(() => {
    if (isTemplateID !== undefined) {
      setValue('nodes.cloud.isTemplateID', isTemplateID);
    }
  }, [isTemplateID, setValue]);

  return (
    <>
      <NumberField control={control} name="nodes.cloud.cpus" label="Number of CPUs" required integer min={1} />
      <NumberField control={control} name="nodes.cloud.memory" label="Memory in MB" required integer min={MIN_MEMORY} />
      {disks.map(({id}, i) => (
        <div key={id} role="group" aria-label={`Disk ${i + 1}`} className="flex items-start gap-2">
          <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2">
            <NumberField
              control={control}
              name={`nodes.cloud.disks.${i}.size`}
              label="Disk Size in GB"
              integer
              min={0}
            />
            <SuggestField
              control={control}
              name={`nodes.cloud.disks.${i}.performanceType`}
              label="Disk Type"
              lookup={diskTypes}
              options={(diskTypes.data ?? []).map(({id: type = ''}) => type)}
            />
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="mt-5"
            aria-label={`Delete Disk ${i + 1}`}
            onClick={() => remove(i)}
          >
            <Trash2 />
          </Button>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        className="w-fit"
        onClick={() => append({size: DEFAULT_DISK_SIZE, performanceType: ''})}
      >
        <Plus /> Add Disk
      </Button>
      <SuggestField
        control={control}
        name="nodes.cloud.template"
        label="Template Name or ID"
        required
        lookup={templates}
        options={[...templateNames, ...templateIds]}
        fallback={templateNames[0]}
      />
      <SuggestField
        control={control}
        name="nodes.cloud.vlanID"
        label="VLAN ID"
        required
        lookup={vlans}
        options={vlanIds}
        fallback={vlanIds[0]}
      />
    </>
  );
}

const toNodeSpec = ({cpus, memory, disks, template, isTemplateID, vlanID}: NodeValues): AnexiaNodeSpec => ({
  cpus,
  memory,
  disks: disks.filter(({size}) => size),
  template: isTemplateID ? '' : template,
  templateID: isTemplateID ? template : '',
  vlanID,
});

export const anexia = defineProvider<'anexia', ClusterValues, NodeValues>({
  cluster: {
    schema: clusterSchema,
    defaults: {token: ''},
    Fields: ClusterFields,
    toSpec: ({token}) => ({token}),
  },
  nodes: {
    schema: nodeSchema,
    defaults: spec => ({
      cpus: spec?.cpus ?? 1,
      memory: spec?.memory ?? MIN_MEMORY,
      disks: spec?.disks?.length
        ? spec.disks.map(({size, performanceType = ''}) => ({size, performanceType}))
        : [{size: DEFAULT_DISK_SIZE, performanceType: ''}],
      template: spec?.template || spec?.templateID || '',
      isTemplateID: !spec?.template && !!spec?.templateID,
      vlanID: spec?.vlanID ?? '',
    }),
    Fields: NodeFields,
    toSpec: toNodeSpec,
    summary: ({cpus, memory, disks, template, templateID, vlanID}) => [
      ['Number of CPUs', cpus],
      ['Memory in MB', memory],
      ['Disks', disks?.map(({size, performanceType}) => [`${size} GB`, performanceType].filter(Boolean).join(' '))],
      ['Template ID', templateID],
      ['Template Name', template],
      ['VLAN ID', vlanID],
    ],
    useQuotaPayload: values => ({anexiaNodeSpec: toNodeSpec(values)}),
  },
});
