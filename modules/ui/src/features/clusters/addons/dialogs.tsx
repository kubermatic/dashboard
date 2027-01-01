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
import {ArrowLeft} from '@kubermatic/ui-kit/icons';
import {zodResolver} from '@hookform/resolvers/zod';
import {useMutation, useQueryClient} from '@tanstack/react-query';
import {useState, type ReactNode} from 'react';
import {useForm} from 'react-hook-form';
import {z} from 'zod';
import {
  createAddonV2,
  patchAddonV2,
  type Addon,
  type AddonConfig,
  type AddonFormControl,
  type Cluster,
} from '@/api/generated';
import {FormDialog} from '@/components/form-dialog';
import {CheckField, NumberField, TextField} from '@/components/form-fields';
import {notify} from '@/lib/notify';
import {CatalogDialog, CatalogEntry} from '../catalog-dialog';
import {addonsKey, logoOf, mergeVariables, textOf} from './data';

interface DialogProps {
  projectId: string;
  cluster: Cluster;
  configs: AddonConfig[];
  onClose: () => void;
}

export function InstallAddonDialog({names, ...props}: DialogProps & {names: string[]}): ReactNode {
  const [selected, setSelected] = useState<string>();
  if (selected) {
    return <AddonDialog {...props} name={selected} onBack={() => setSelected(undefined)} />;
  }
  return (
    <CatalogDialog
      title="Install Addon"
      description="Addons are extensions provided by Kubermatic to expand cluster capabilities."
      items={names.map(name => {
        const config = props.configs.find(item => item.name === name);
        return {name, title: name, description: config?.spec?.shortDescription, logo: logoOf(config)};
      })}
      searchLabel="Search addons"
      emptyMessage="No addons found."
      onSelect={setSelected}
      onClose={props.onClose}
    />
  );
}

const schemaFor = (controls: AddonFormControl[]): z.ZodType<Values, Values> =>
  z.object({continuouslyReconcile: z.boolean(), variables: z.array(z.unknown())}).superRefine(({variables}, context) =>
    controls.forEach(({required}, i) => {
      if (required && (variables[i] === undefined || variables[i] === null || variables[i] === '')) {
        context.addIssue({code: 'custom', path: ['variables', i], message: 'Required'});
      }
    }),
  );

interface Values {
  continuouslyReconcile: boolean;
  /** In the order of the fields, because the names of variables can contain dots. */
  variables: unknown[];
}

interface AddonDialogProps extends DialogProps {
  name: string;
  /** The addon to change. Without it, a new one is installed. */
  addon?: Addon;
  onBack?: () => void;
}

/** The settings of an addon. Its configuration tells which fields there are. */
export function AddonDialog(props: AddonDialogProps): ReactNode {
  const {projectId, cluster, name, addon, onBack, onClose} = props;
  // The fields must not change while they are open.
  const [config] = useState(() => props.configs.find(item => item.name === name));
  const queryClient = useQueryClient();
  const controls = config?.spec?.formSpec ?? [];
  const old = addon?.spec?.variables;
  const {control, handleSubmit} = useForm({
    resolver: zodResolver(schemaFor(controls)),
    defaultValues: {
      continuouslyReconcile: addon?.spec?.continuouslyReconcile ?? false,
      variables: controls.map(
        ({internalName = '', type, required}) =>
          old?.[internalName] ?? (type === 'boolean' && required ? false : undefined),
      ),
    },
    mode: 'onTouched',
  });

  const save = useMutation({
    mutationFn: async ({continuouslyReconcile, variables}: Values): Promise<unknown> => {
      const path = {project_id: projectId, cluster_id: cluster.id!};
      const body = {name, spec: {variables: mergeVariables(old, controls, variables), continuouslyReconcile}};
      return addon
        ? patchAddonV2({path: {...path, addon_id: name}, body, throwOnError: true})
        : createAddonV2({path, body, throwOnError: true});
    },
    onSuccess: () => {
      notify.success(addon ? `Updated the ${name} addon` : `Added the ${name} addon to the ${cluster.name} cluster`);
      void queryClient.invalidateQueries({queryKey: addonsKey(projectId, cluster.id!)});
      onClose();
    },
  });

  return (
    <FormDialog
      title={addon ? 'Edit Addon' : 'Install Addon'}
      description={
        addon && (
          <>
            Edit <b>{name}</b> addon of <b>{cluster.name}</b> cluster
          </>
        )
      }
      submitLabel={addon ? 'Save Changes' : 'Install Addon'}
      busy={save.isPending}
      onSubmit={handleSubmit(values => save.mutate(values))}
      onClose={onClose}
    >
      {onBack && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          disabled={save.isPending}
          onClick={onBack}
        >
          <ArrowLeft />
          Select Another Addon
        </Button>
      )}
      <CatalogEntry item={{name, title: name, description: textOf(config?.spec?.description), logo: logoOf(config)}} />
      {controls.map(({internalName, displayName, helpText, required, type}, i) => {
        const field = {
          control,
          name: `variables.${i}`,
          label: displayName ?? internalName ?? '',
          description: helpText,
          required,
        } as const;
        switch (type) {
          case 'number':
            return <NumberField key={internalName} {...field} />;
          case 'boolean':
            return <CheckField key={internalName} {...field} />;
          case 'text':
          case 'text-area':
            return <TextField key={internalName} {...field} multiline={type === 'text-area'} />;
          default:
            return null;
        }
      })}
      <CheckField
        control={control}
        name="continuouslyReconcile"
        label="Continuously reconcile addon"
        description="With this flag enabled the addon cannot be deleted or modified outside of the UI after installation."
      />
    </FormDialog>
  );
}
