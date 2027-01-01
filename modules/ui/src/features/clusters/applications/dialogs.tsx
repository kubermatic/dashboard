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

import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Button,
  DescriptionItem,
  DescriptionList,
  ErrorState,
  Spinner,
} from '@kubermatic/ui-kit';
import {ArrowLeft} from '@kubermatic/ui-kit/icons';
import {zodResolver} from '@hookform/resolvers/zod';
import {useQuery} from '@tanstack/react-query';
import {useState, type ReactNode} from 'react';
import {useForm, useWatch, type Control} from 'react-hook-form';
import {z} from 'zod';
import {
  getApplicationInstallation,
  type Application,
  type ApplicationDefinition,
  type ApplicationDefinitionListItem,
  type ApplicationInstallation,
  type Cluster,
} from '@/api/generated';
import {FormDialog} from '@/components/form-dialog';
import {SelectField, TextField, toOptions, YamlFormField} from '@/components/form-fields';
import {YamlField, yamlText} from '@/components/yaml-field';
import {required, resourceName} from '@/lib/validation';
import {CatalogDialog, CatalogEntry, type CatalogItem} from '../catalog-dialog';
import {
  applicationsKey,
  defaultValuesOf,
  defaultVersionOf,
  idOf,
  isCni,
  isEnforced,
  isSystem,
  logoOf,
  sourceOf,
  titleOf,
  useDefaultNamespace,
  useDefinition,
  valuesOf,
} from './data';

const DUPLICATE = 'An application with this name already exists in the selected application resources namespace.';

const schemaFor = (others: Application[]): z.ZodType<Values, Values> =>
  z
    .object({
      version: required,
      namespace: resourceName('Namespace'),
      name: resourceName('Name'),
      resourcesNamespace: resourceName('Namespace'),
      values: yamlText,
    })
    .superRefine(({name, resourcesNamespace}, context) => {
      if (others.some(other => other.name === name && other.spec?.namespace?.name === resourcesNamespace)) {
        context.addIssue({code: 'custom', path: ['name'], message: DUPLICATE});
      }
    });

interface Values {
  version: string;
  /** Of the application installation. */
  namespace: string;
  name: string;
  resourcesNamespace: string;
  values: string;
}

export interface AddApplicationDialogProps {
  definitions: ApplicationDefinitionListItem[];
  installed: Application[];
  busy: boolean;
  /** Has to call `close` when the application was added. */
  onAdd: (application: Application, close: () => void) => void;
  onClose: () => void;
}

export function AddApplicationDialog(props: AddApplicationDialogProps): ReactNode {
  const {definitions, onClose} = props;
  const [selected, setSelected] = useState<string>();

  if (selected) {
    return <AddFormLoader {...props} name={selected} onBack={() => setSelected(undefined)} />;
  }

  return (
    <CatalogDialog
      title="Add Application"
      description="Select an application to install into the cluster."
      items={definitions.filter(definition => !isCni(definition)).map(toItem)}
      searchLabel="Search applications"
      emptyMessage="No applications found."
      onSelect={setSelected}
      onClose={onClose}
    />
  );
}

const toItem = (definition: ApplicationDefinitionListItem): CatalogItem => ({
  name: definition.name ?? '',
  title: titleOf(definition),
  description: definition.spec?.description,
  logo: logoOf(definition),
});

/** What the application is, with links to learn more. */
function About({definition}: {definition: ApplicationDefinitionListItem}): ReactNode {
  const links = [
    ['Documentation', definition.spec?.documentationURL],
    ['Source', definition.spec?.sourceURL],
  ] as const;
  return (
    <CatalogEntry item={toItem(definition)}>
      <span className="flex gap-4 text-sm">
        {links.map(
          ([label, url]) =>
            url && (
              <a key={label} className="underline" href={url} target="_blank" rel="noopener noreferrer">
                {label}
              </a>
            ),
        )}
      </span>
    </CatalogEntry>
  );
}

/** Shown until everything for a form is there. */
function LoadingDialog({title, error, onRetry, onClose}: LoadingDialogProps): ReactNode {
  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <DialogBody>{error ? <ErrorState error={error} onRetry={onRetry} /> : <Spinner />}</DialogBody>
      </DialogContent>
    </Dialog>
  );
}

interface LoadingDialogProps {
  title: string;
  error: unknown;
  onRetry: () => void;
  onClose: () => void;
}

interface AddFormProps extends AddApplicationDialogProps {
  onBack: () => void;
}

function AddFormLoader({name, ...props}: AddFormProps & {name: string}): ReactNode {
  const definition = useDefinition(name);
  const namespace = useDefaultNamespace();
  if (!definition.data || namespace.isPending) {
    return (
      <LoadingDialog
        title="Add Application"
        error={definition.error}
        onRetry={() => void definition.refetch()}
        onClose={props.onClose}
      />
    );
  }
  return <AddForm {...props} definition={definition.data} defaultNamespace={namespace.data} />;
}

function AddForm(props: AddFormProps & {definition: ApplicationDefinition; defaultNamespace?: string}): ReactNode {
  const {definition, defaultNamespace, installed, busy, onAdd, onBack, onClose} = props;
  const {name = '', spec} = definition;
  const {control, handleSubmit} = useForm({
    resolver: zodResolver(schemaFor(installed)),
    defaultValues: {
      version: defaultVersionOf(definition),
      namespace: defaultNamespace || name,
      name,
      resourcesNamespace: spec?.defaultNamespace?.name || name,
      values: defaultValuesOf(definition),
    },
    mode: 'onTouched',
  });

  const submit = handleSubmit(values => {
    const {resourcesNamespace} = values;
    onAdd(
      {
        name: values.name,
        namespace: values.namespace,
        spec: {
          applicationRef: {name, version: values.version},
          // The default can also have labels and annotations.
          namespace:
            resourcesNamespace === spec?.defaultNamespace?.name
              ? spec.defaultNamespace
              : {name: resourcesNamespace, create: true},
          valuesBlock: values.values,
        },
      },
      onClose,
    );
  });

  return (
    <FormDialog title="Add Application" submitLabel="Add Application" busy={busy} onSubmit={submit} onClose={onClose}>
      <Button type="button" variant="outline" size="sm" className="self-start" disabled={busy} onClick={onBack}>
        <ArrowLeft />
        Select Another Application
      </Button>
      <About definition={definition} />
      <VersionField control={control} definition={definition} />
      <PlaceFields control={control} />
      <YamlFormField
        control={control}
        name="values"
        label="values.yaml"
        description="Optional: Use custom values to override the default configuration for this application."
      />
    </FormDialog>
  );
}

interface FieldsProps {
  control: Control<Values>;
  disabled?: boolean;
}

function VersionField({control, disabled, definition}: FieldsProps & {definition: ApplicationDefinition}): ReactNode {
  const {method = '', versions = []} = definition.spec ?? {};
  const version = useWatch({control, name: 'version'});
  const source = sourceOf(versions.find(item => item.version === version));
  return (
    <SelectField
      control={control}
      name="version"
      label="Version"
      required
      disabled={disabled}
      description={
        disabled
          ? 'Application version upgrades are not supported for system applications.'
          : `Method: ${method}${source ? `, source: ${source}` : ''}`
      }
      options={toOptions(versions.flatMap(({version: name}) => name || []))}
    />
  );
}

/** Name and namespaces. They cannot be changed after the installation. */
function PlaceFields({control, disabled}: FieldsProps): ReactNode {
  return (
    <>
      <TextField
        control={control}
        name="namespace"
        label="Application Installation Namespace"
        description="Namespace where application installation will be created."
        required
        disabled={disabled}
      />
      <TextField control={control} name="name" label="Name" required disabled={disabled} />
      <TextField
        control={control}
        name="resourcesNamespace"
        label="Application Resources Namespace"
        description="Namespace where application resources will be deployed."
        required
        disabled={disabled}
      />
    </>
  );
}

export interface EditApplicationDialogProps {
  projectId: string;
  /** The cluster in which the application runs, or the spec of a new cluster. */
  cluster: Cluster;
  application: ApplicationInstallation;
  /** The other applications of the cluster. */
  others: Application[];
  busy: boolean;
  onSave: (application: ApplicationInstallation) => void;
  onClose: () => void;
}

/** Edits an application, or shows it when it is enforced. */
export function EditApplicationDialog(props: EditApplicationDialogProps): ReactNode {
  const {projectId, cluster, application, onClose} = props;
  const {name = '', namespace = ''} = application;
  const isInstalled = !!application.creationTimestamp;
  const definition = useDefinition(application.spec?.applicationRef?.name ?? '');
  // The list does not contain the values.
  const installation = useQuery({
    queryKey: [...applicationsKey(projectId, cluster.id ?? ''), namespace, name],
    queryFn: async ({signal}) =>
      (
        await getApplicationInstallation({
          path: {project_id: projectId, cluster_id: cluster.id!, namespace, appinstall_name: name},
          signal,
          throwOnError: true,
        })
      ).data as ApplicationInstallation,
    enabled: isInstalled,
    // Always start with the current values.
    gcTime: 0,
  });
  const full = isInstalled ? installation.data : application;
  if (!definition.data || !full) {
    return (
      <LoadingDialog
        title={isEnforced(application) ? 'View Application' : 'Edit Application'}
        error={definition.error ?? installation.error}
        onRetry={() => {
          void definition.refetch();
          if (isInstalled) {
            void installation.refetch();
          }
        }}
        onClose={onClose}
      />
    );
  }
  return isEnforced(full) ? (
    <ViewDialog {...props} application={full} definition={definition.data} />
  ) : (
    <EditForm {...props} application={full} definition={definition.data} />
  );
}

interface LoadedProps extends EditApplicationDialogProps {
  definition: ApplicationDefinition;
}

function Subject({
  verb,
  application,
  cluster,
}: {verb: string} & Pick<LoadedProps, 'application' | 'cluster'>): ReactNode {
  return (
    <>
      {verb} <b>{application.name}</b> application
      {cluster.name && (
        <>
          {' '}
          of <b>{cluster.name}</b> cluster
        </>
      )}
    </>
  );
}

function Place({application}: {application: ApplicationInstallation}): ReactNode {
  return (
    <DescriptionList>
      <DescriptionItem term="Name">{application.name}</DescriptionItem>
      <DescriptionItem term="Installation Namespace">{application.namespace}</DescriptionItem>
      <DescriptionItem term="Resources Namespace">{application.spec?.namespace?.name}</DescriptionItem>
    </DescriptionList>
  );
}

function ViewDialog({application, definition, cluster, onClose}: LoadedProps): ReactNode {
  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>View Application</DialogTitle>
          <DialogDescription>
            <Subject verb="View" application={application} cluster={cluster} />. It is enforced and cannot be changed.
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="flex flex-col gap-4">
          <About definition={definition} />
          <Place application={application} />
          <DescriptionList>
            <DescriptionItem term="Version">{application.spec?.applicationRef?.version}</DescriptionItem>
          </DescriptionList>
          <YamlField label="values.yaml (read only)" value={valuesOf(application.spec)} readOnly />
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}

function EditForm({application, definition, cluster, others, busy, onSave, onClose}: LoadedProps): ReactNode {
  const {creationTimestamp, spec} = application;
  const {control, handleSubmit} = useForm({
    // An installed application keeps its name, which therefore needs no check.
    resolver: zodResolver(
      schemaFor(creationTimestamp ? [] : others.filter(other => idOf(other) !== idOf(application))),
    ),
    defaultValues: {
      version: spec?.applicationRef?.version ?? '',
      namespace: application.namespace ?? '',
      name: application.name ?? '',
      resourcesNamespace: spec?.namespace?.name ?? '',
      values: valuesOf(spec),
    },
    mode: 'onTouched',
  });

  const submit = handleSubmit(values => {
    onSave({
      ...application,
      name: values.name,
      namespace: values.namespace,
      spec: {
        ...spec,
        applicationRef: {...spec?.applicationRef, version: values.version},
        namespace: {...spec?.namespace, name: values.resourcesNamespace},
        valuesBlock: values.values,
        // The old format of the values. The API would restore them if the text is empty.
        values: undefined,
      },
    });
  });

  return (
    <FormDialog
      title="Edit Application"
      description={<Subject verb="Edit" application={application} cluster={cluster} />}
      submitLabel="Save Changes"
      busy={busy}
      onSubmit={submit}
      onClose={onClose}
    >
      <About definition={definition} />
      {creationTimestamp && <Place application={application} />}
      <VersionField control={control} definition={definition} disabled={isSystem(application)} />
      {!creationTimestamp && <PlaceFields control={control} disabled={isSystem(application)} />}
      <YamlFormField control={control} name="values" label="values.yaml" />
    </FormDialog>
  );
}
