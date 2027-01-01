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
  Autocomplete,
  Button,
  Checkbox,
  Field,
  Input,
  KeyValueEditor,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  ToggleGroup,
  ToggleGroupItem,
  type KeyValueError,
} from '@kubermatic/ui-kit';
import {Pencil, Plus, Shuffle, Trash2} from '@kubermatic/ui-kit/icons';
import {useQuery, type UseQueryResult} from '@tanstack/react-query';
import {useEffect, useMemo, useState, type ReactNode} from 'react';
import {useController, useFormContext, useWatch, type Control} from 'react-hook-form';
import {edition} from '@edition';
import {ApiError} from '@/api/errors';
import {
  getNodeUpgrades,
  listOperatingSystemProfiles,
  listOperatingSystemProfilesForCluster,
  listSystemLabels,
  type Application,
  type Datacenter,
  type MasterVersion,
  type NodeDeployment,
  type OperatingSystemProfile,
  type ResourceLabelMap,
} from '@/api/generated';
import {CheckField, NumberField, TagsField, TextField} from '@/components/form-fields';
import {SystemName} from '@/components/logos';
import {useProject} from '@/data/projects';
import {useAdminSettings, useLoadedAdminSettings} from '@/data/settings';
import type {Provider} from '@/lib/clusters';
import {randomName} from '@/lib/random-name';
import {
  mergeApplications,
  toApplication,
  useApplications,
  useDefaultApplications,
  useDefaultNamespace,
  useDefinition,
} from '../applications/data';
import {EditApplicationDialog} from '../applications/dialogs';
import {PROVIDER_FORMS} from '../providers';
import {useCloud} from '../providers/cloud';
import {FieldGroup} from '../providers/form-parts';
import {LookupField} from '../providers/lookup-field';
import type {ProviderForm} from '../providers/types';

import {
  availableSystems,
  defaultProfile,
  hasReplicas,
  nodeDefaults,
  OPERATING_SYSTEMS,
  profilesFor,
  profileOf,
  systemOf,
  TAINT_EFFECTS,
  type NodesValues,
  type OperatingSystem,
} from './model';
import {Labels, Properties, Taints, toProperties, visibleAnnotations, type Property} from './properties';

export {nodesSchema, toNodeDeployment, OPERATING_SYSTEMS, type NodesValues, type OperatingSystem} from './model';

const AUTOSCALER = 'cluster-autoscaler';

interface NodeDefaultsOptions {
  provider: Provider;
  datacenter?: Datacenter;
  projectId: string;
  /** Machines to edit, or the ones of a template. */
  deployment?: NodeDeployment;
}

/** Values for new machines, or for the given ones. Undefined while something is loading. */
export function useNodeDefaults(options: NodeDefaultsOptions): NodesValues | undefined {
  const {provider, datacenter, projectId, deployment} = options;
  const settings = useLoadedAdminSettings();
  const project = useProject(projectId).data;
  const labels = useQuery({
    queryKey: ['system-labels'],
    queryFn: async ({signal}) => (await listSystemLabels({signal, throwOnError: true})).data as ResourceLabelMap,
    staleTime: Infinity,
  });
  const restrictedLabels = labels.data?.nodedeployment;
  const isReady = !!settings && !!project && !labels.isPending;
  return useMemo(
    () => (isReady ? nodeDefaults({provider, datacenter, settings, project, restrictedLabels, deployment}) : undefined),
    [isReady, provider, datacenter, settings, project, restrictedLabels, deployment],
  );
}

/** The part of the form that this file uses. The wizard has more. */
interface FormValues {
  nodes: NodesValues;
  applications?: Application[];
}

interface NodesFieldsProps {
  provider: Provider;
  mode: 'wizard' | 'dialog';
  /** Only in the dialog. */
  clusterVersion?: string;
  /** The machines before the change, when existing ones are edited. */
  previous?: NodesValues;
  /** Not for cluster templates, which do not create machines. */
  showQuota?: boolean;
  /** The machines need more than the project may use. */
  onQuotaExceeded?: (exceeded: boolean) => void;
}

/** Everything about the machines, at `nodes` of the form. Needs the context of the provider, see CloudContext. */
export function NodesFields(props: NodesFieldsProps): ReactNode {
  const {provider, mode, clusterVersion, previous, showQuota = true, onQuotaExceeded} = props;
  const {control, setValue} = useFormContext<FormValues>();
  const nodes = PROVIDER_FORMS[provider]?.nodes;
  const os = useWatch({control, name: 'nodes.os'});
  const {protectedAnnotations = []} = useAdminSettings().annotations ?? {};

  return (
    <>
      {!previous && (
        <div className="flex items-start gap-2">
          <div className="flex-1">
            <TextField
              control={control}
              id="km-node-name-input"
              name="nodes.name"
              label="Name"
              description="Leave this field blank to use automatic name generation."
            />
          </div>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="mt-5"
            aria-label="Generate name"
            onClick={() => setValue('nodes.name', randomName(), {shouldDirty: true, shouldValidate: true})}
          >
            <Shuffle />
          </Button>
        </div>
      )}
      {hasReplicas(provider) && (
        <NumberField
          control={control}
          id="km-node-count-input"
          name="nodes.replicas"
          label="Replicas"
          required
          integer
          min={0}
        />
      )}
      {mode === 'dialog' && provider !== 'edge' && (
        <KubeletField clusterVersion={clusterVersion} current={previous?.kubelet} />
      )}
      {nodes && showQuota && (
        <Quota
          key={`quota-${provider}`}
          nodes={nodes}
          previous={previous}
          onExceeded={onQuotaExceeded ?? (() => undefined)}
        />
      )}
      {nodes && <nodes.Fields />}
      <SystemFields provider={provider} />
      {os && <ProfileField key={`profile-${provider}`} provider={provider} mode={mode} nodes={nodes} />}
      {hasReplicas(provider) && (
        <FieldGroup
          title="Cluster Autoscaling"
          description="Autoscaling of machines requires the Cluster Autoscaler application to be installed. The addon for cluster-autoscaler has been deprecated in favor of the application. Please make sure to remove the addon from the cluster before enabling this option."
        >
          {mode === 'wizard' ? <WizardAutoscaling /> : <DialogAutoscaling />}
        </FieldGroup>
      )}
      <PairsField control={control} name="labels" label="Node Labels" add="Add Node Label" />
      <PairsField
        control={control}
        name="annotations"
        label="Node Annotations"
        description="Annotations for the nodes created against this machine deployment"
        add="Add Node Annotation"
        protectedKeys={protectedAnnotations}
      />
      {provider !== 'edge' && <TaintsField control={control} />}
      <PairsField
        control={control}
        name="deploymentAnnotations"
        label="Machine Deployment Annotations"
        description="Annotations for the machine deployment object"
        add="Add Machine Deployment Annotation"
        protectedKeys={protectedAnnotations}
      />
      {provider === 'kubevirt' && (
        <PairsField
          control={control}
          name="deploymentLabels"
          label="Machine Deployment Labels"
          add="Add Machine Deployment Label"
        />
      )}
    </>
  );
}

function KubeletField({clusterVersion, current}: {clusterVersion?: string; current?: string}): ReactNode {
  const {control} = useFormContext<FormValues>();
  const versions = useQuery({
    queryKey: ['node-upgrades', clusterVersion],
    queryFn: async ({signal}) =>
      ((await getNodeUpgrades({query: {control_plane_version: clusterVersion}, signal, throwOnError: true})).data ??
        []) as MasterVersion[],
    meta: {silent: true},
  });
  // The generated type of a version is an object, but the API sends a string.
  const available = (versions.data ?? []).map(({version}) => String(version));
  // Opening the dialog must not change the version of existing machines.
  const options = current && versions.data && !available.includes(current) ? [current, ...available] : available;
  return (
    <LookupField
      control={control}
      name="nodes.kubelet"
      label="kubelet Version"
      required
      lookup={versions}
      options={options.map(version => ({value: version, label: version}))}
      fallback={clusterVersion && options.includes(clusterVersion) ? clusterVersion : options.at(-1)}
    />
  );
}

type NodePart = NonNullable<ProviderForm['nodes']>;

interface QuotaProps {
  nodes: NodePart;
  previous?: NodesValues;
  onExceeded: (exceeded: boolean) => void;
}

function Quota({nodes, previous, onExceeded}: QuotaProps): ReactNode {
  const {projectId} = useCloud();
  const {control} = useFormContext<FormValues>();
  const [cloud, replicas] = useWatch({control, name: ['nodes.cloud', 'nodes.replicas']});
  const {useQuotaPayload} = nodes;
  const size = useQuotaPayload(cloud);
  const oldSize = useQuotaPayload(previous?.cloud ?? cloud);
  if (!edition.QuotaEstimate) {
    return null;
  }
  return (
    <edition.QuotaEstimate
      projectId={projectId}
      payload={
        size && {
          ...size,
          replicas: replicas ?? 0,
          ...(previous && oldSize && {replacedResources: {...oldSize, replicas: previous.replicas}}),
        }
      }
      onExceeded={onExceeded}
    />
  );
}

function SystemFields({provider}: {provider: Provider}): ReactNode {
  const {control, setValue} = useFormContext<FormValues>();
  const {field, fieldState} = useController({control, name: 'nodes.os'});
  const saved = useWatch({control, name: 'nodes.fixed.os'});
  const settings = useAdminSettings();
  const {data: project} = useProject(useCloud().projectId);
  const enforced = !!settings.machineDeploymentOptions?.autoUpdatesEnforced;
  const available = availableSystems(provider, settings, project);
  const offered = (Object.keys(OPERATING_SYSTEMS) as OperatingSystem[]).filter(
    os => available.includes(os) || os === saved,
  );
  const os = field.value;

  return (
    <>
      <Field
        label="Operating System"
        required
        error={
          fieldState.error?.message ??
          (offered.length === 0 && 'No operating system supported. Please contact your administrator.')
        }
      >
        <ToggleGroup
          className="h-auto w-fit flex-wrap"
          aria-label="Operating System"
          value={os ? [os] : []}
          onValueChange={([next]) => {
            // Clicking the selected one again would leave none.
            if (next) {
              field.onChange(next);
              // The profile belongs to the old system. ProfileField selects the next one.
              setValue('nodes.osp', '');
            }
          }}
        >
          {offered.map(name => (
            <ToggleGroupItem key={name} value={name}>
              <SystemName system={name}>{OPERATING_SYSTEMS[name]}</SystemName>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </Field>
      {os === 'rhel' && (
        <>
          <TextField
            control={control}
            name="nodes.rhel.user"
            label="RHEL Subscription Manager User"
            description="RHEL Subscription Manager User is required to register a machine."
          />
          <TextField
            control={control}
            name="nodes.rhel.password"
            label="RHEL Subscription Manager Password"
            description="RHEL Subscription Manager Password is required to register a machine."
            secret
          />
          <TextField
            control={control}
            name="nodes.rhel.offlineToken"
            label="RHEL Subscription Manager Offline Token"
            description="Offline token is required to remove subscriptions."
            secret
          />
        </>
      )}
      {os === 'flatcar' && (
        <>
          <CheckField
            control={control}
            id="disableAutoUpdate"
            name="nodes.disableAutoUpdate"
            label="Disable auto-update"
            description={enforced && 'Enforced by your administrator.'}
            disabled={enforced}
          />
          <FieldGroup title="Static Network Configuration">
            <TextField
              control={control}
              name="nodes.network.cidr"
              label="CIDR"
              description="Address for the machine."
            />
            <TextField
              control={control}
              name="nodes.network.gateway"
              label="Gateway"
              description="Routing gateway address."
            />
            <TagsField control={control} name="nodes.network.dnsServers" label="DNS Servers" />
          </FieldGroup>
        </>
      )}
      {os && os !== 'flatcar' && (
        <CheckField
          control={control}
          id="upgradeOnBoot"
          name="nodes.upgradeOnBoot"
          label="Upgrade system on first boot"
          description={enforced && 'Enforced by your administrator.'}
          disabled={enforced}
        />
      )}
    </>
  );
}

/** The profiles that exist in the cluster, or for a new cluster in its seed. */
function useProfiles(mode: NodesFieldsProps['mode']): UseQueryResult<OperatingSystemProfile[]> {
  const {projectId, clusterId = '', datacenter} = useCloud();
  const seed = datacenter.spec?.seed ?? '';
  return useQuery({
    queryKey: ['operating-system-profiles', mode, projectId, mode === 'wizard' ? seed : clusterId],
    queryFn: async ({signal}) => {
      const {data} =
        mode === 'wizard'
          ? await listOperatingSystemProfiles({path: {seed_name: seed}, signal, throwOnError: true})
          : await listOperatingSystemProfilesForCluster({
              path: {project_id: projectId, cluster_id: clusterId},
              signal,
              throwOnError: true,
            });
      return (data ?? []) as OperatingSystemProfile[];
    },
    // The field also accepts a name that is not in the list.
    meta: {silent: true},
  });
}

interface ProfileFieldProps {
  provider: Provider;
  mode: NodesFieldsProps['mode'];
  nodes?: NodePart;
}

const useNoVersion = (): undefined => undefined;

function ProfileField({provider, mode, nodes}: ProfileFieldProps): ReactNode {
  const {control, setValue} = useFormContext<FormValues>();
  const {datacenter} = useCloud();
  const {field, fieldState} = useController({control, name: 'nodes.osp'});
  const [os, cloud] = useWatch({control, name: ['nodes.os', 'nodes.cloud']});
  const useImageVersion = nodes?.useImageVersion ?? useNoVersion;
  const imageVersion = useImageVersion(cloud);
  const profiles = useProfiles(mode);
  const all = profiles.data ?? [];
  const supported = profilesFor(all, provider, os, imageVersion);
  const preferred = defaultProfile(supported, os, datacenter);

  // Keeps what the user or the existing machines have, except a profile that is known not to fit.
  const {value} = field;
  const isUnfit = all.some(({name}) => name === value) && !supported.includes(value);
  const ready = !!profiles.data;
  useEffect(() => {
    if (ready && isUnfit) {
      setValue('nodes.osp', preferred);
    }
  }, [ready, isUnfit, preferred, setValue]);
  // Not when the user clears the field, so the value is no dependency.
  const {getValues} = useFormContext<FormValues>();
  useEffect(() => {
    if (ready && !getValues('nodes.osp')) {
      setValue('nodes.osp', preferred);
    }
  }, [ready, os, preferred, getValues, setValue]);

  return (
    <Field
      label="Operating System Profile"
      description="Leave this field blank to use default operating system profile."
      error={fieldState.error?.message}
    >
      <Autocomplete
        options={supported}
        value={value ?? ''}
        loading={profiles.isPending}
        onValueChange={field.onChange}
      />
    </Field>
  );
}

function LimitFields({disabled}: {disabled: boolean}): ReactNode {
  const {control} = useFormContext<FormValues>();
  const [min, max] = useWatch({control, name: ['nodes.minReplicas', 'nodes.maxReplicas']});
  const isLimited = (min ?? null) !== null || (max ?? null) !== null;
  return (
    <>
      <NumberField
        control={control}
        name="nodes.minReplicas"
        label="Min Replicas"
        description="The minimum number of replicas for autoscaling. Minimum value can be 0."
        integer
        min={0}
        required={isLimited}
        disabled={disabled}
      />
      <NumberField
        control={control}
        name="nodes.maxReplicas"
        label="Max Replicas"
        description="The maximum number of replicas for autoscaling. Maximum value can be 1000."
        integer
        min={1}
        required={isLimited}
        disabled={disabled}
      />
    </>
  );
}

/** For an existing cluster: the application has to be there. */
function DialogAutoscaling(): ReactNode {
  const {projectId, clusterId = ''} = useCloud();
  const applications = useApplications(projectId, clusterId, true);
  const isInstalled = !!applications.data?.some(({spec}) => spec?.applicationRef?.name === AUTOSCALER);
  return (
    <>
      {!applications.isPending && !isInstalled && (
        <p className="text-sm text-muted-foreground">
          To configure autoscaling, the Cluster Autoscaler application needs to be installed on the cluster
        </p>
      )}
      <LimitFields disabled={!isInstalled} />
    </>
  );
}

/** For a new cluster: installs the application with it. */
function WizardAutoscaling(): ReactNode {
  const {control, setValue} = useFormContext<FormValues>();
  const {projectId, datacenter} = useCloud();
  const [editing, setEditing] = useState(false);
  const definition = useDefinition(AUTOSCALER);
  // Undefined until the step for applications has filled in the default ones.
  const chosen = useWatch({control, name: 'applications'});
  const {data: defaults} = useDefaultApplications(datacenter.metadata?.name ?? '');
  const applications = chosen ?? defaults;
  const namespace = useDefaultNamespace();
  const isAutoscaler = ({spec}: Application): boolean => spec?.applicationRef?.name === AUTOSCALER;
  const autoscaler = applications?.find(isAutoscaler);
  const isMissing = definition.error instanceof ApiError && definition.error.status === 404;

  const update = (next?: Application): void => {
    const others = (applications ?? []).filter(application => !isAutoscaler(application));
    setValue('applications', next ? mergeApplications(others, [next]) : others, {shouldDirty: true});
  };
  const toggle = (enabled: boolean): void => {
    update(enabled && definition.data ? toApplication(definition.data, namespace.data) : undefined);
    if (!enabled) {
      setValue('nodes.minReplicas', null);
      setValue('nodes.maxReplicas', null);
    }
  };

  return (
    <>
      {isMissing && (
        <p className="text-sm text-muted-foreground">
          To configure autoscaling, the Cluster Autoscaler application must be present in the applications catalog.
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex w-fit items-center gap-2 text-sm">
          <Checkbox
            id="km-enable-cluster-autoscaling-app"
            checked={!!autoscaler}
            disabled={!definition.data || !applications || namespace.isPending}
            onCheckedChange={toggle}
          />
          Enable Cluster Autoscaler Application
        </label>
        {autoscaler && (
          <Button type="button" variant="outline" size="sm" onClick={() => setEditing(true)}>
            <Pencil />
            Edit Application Values
          </Button>
        )}
      </div>
      <LimitFields disabled={!autoscaler} />
      {editing && autoscaler && (
        // The dialog has its own form. Its events also reach the elements around it in the React tree.
        <div onSubmit={event => event.stopPropagation()}>
          <EditApplicationDialog
            projectId={projectId}
            cluster={{}}
            application={autoscaler}
            others={applications!.filter(application => !isAutoscaler(application))}
            busy={false}
            onSave={next => {
              update(next);
              setEditing(false);
            }}
            onClose={() => setEditing(false)}
          />
        </div>
      )}
    </>
  );
}

interface PairsFieldProps {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the output of the form does not matter here
  control: Control<FormValues, any, any>;
  name: 'labels' | 'annotations' | 'deploymentLabels' | 'deploymentAnnotations';
  label: string;
  description?: string;
  /** Text of the button for a new row. */
  add: string;
  /** Annotations that are shown but cannot be changed. */
  protectedKeys?: string[];
}

type RowErrors = Partial<Record<'key' | 'value', {message?: string}>>[];

const toErrors = (errors: unknown): (KeyValueError | undefined)[] | undefined =>
  // The type of the library only describes the error of the whole field.
  Array.isArray(errors)
    ? (errors as RowErrors).map(row => row && {key: row.key?.message, value: row.value?.message})
    : undefined;

function PairsField({control, name, label, description, add, protectedKeys = []}: PairsFieldProps): ReactNode {
  const {field, fieldState} = useController({control, name: `nodes.${name}`});
  const fixed = useWatch({control, name: 'nodes.fixed'});
  const locked =
    name === 'annotations' ? fixed?.annotations : name === 'deploymentAnnotations' ? fixed?.deploymentAnnotations : {};
  const shown = Object.fromEntries(Object.entries(locked ?? {}).filter(([key]) => protectedKeys.includes(key)));
  return (
    <FieldGroup title={label} description={description}>
      {Object.keys(shown).length > 0 && <Labels values={shown} />}
      <KeyValueEditor
        value={field.value ?? []}
        errors={toErrors(fieldState.error)}
        addLabel={add}
        onValueChange={pairs => {
          field.onChange(pairs);
          field.onBlur();
        }}
      />
    </FieldGroup>
  );
}

function TaintsField({control}: Pick<PairsFieldProps, 'control'>): ReactNode {
  const {field, fieldState} = useController({control, name: 'nodes.taints'});
  const errors = toErrors(fieldState.error);
  const taints = field.value ?? [];
  const update = (next: NodesValues['taints']): void => {
    field.onChange(next);
    field.onBlur();
  };
  const change = (index: number, part: Partial<NodesValues['taints'][number]>): void =>
    update(taints.map((taint, i) => (i === index ? {...taint, ...part} : taint)));

  return (
    <FieldGroup title="Node Taints">
      {taints.map((taint, i) => (
        <div key={i} className="flex flex-wrap items-start gap-2 sm:flex-nowrap">
          <Field className="min-w-24 flex-1" error={errors?.[i]?.key}>
            <Input
              aria-label={`Taint ${i + 1} key`}
              placeholder="Key"
              value={taint.key}
              onChange={event => change(i, {key: event.target.value})}
            />
          </Field>
          <Field className="min-w-24 flex-1" error={errors?.[i]?.value}>
            <Input
              aria-label={`Taint ${i + 1} value`}
              placeholder="Value"
              value={taint.value}
              onChange={event => change(i, {value: event.target.value})}
            />
          </Field>
          <Select value={taint.effect} onValueChange={effect => change(i, {effect: effect ?? ''})}>
            <SelectTrigger aria-label={`Taint ${i + 1} effect`} className="w-40 shrink-0">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TAINT_EFFECTS.map(effect => (
                <SelectItem key={effect} value={effect}>
                  {effect}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Remove taint ${taint.key || i + 1}`}
            onClick={() => update(taints.filter((_, index) => index !== i))}
          >
            <Trash2 />
          </Button>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="self-start"
        onClick={() => field.onChange([...taints, {key: '', value: '', effect: TAINT_EFFECTS[0]!}])}
      >
        <Plus />
        Add Node Taint
      </Button>
    </FieldGroup>
  );
}

/** The machines of a request, for the summary of the wizard. */
export function NodesSummary({deployment, provider}: {deployment: NodeDeployment; provider: Provider}): ReactNode {
  const hidden = useAdminSettings().annotations?.hiddenAnnotations;
  const {name, spec, labels = {}, annotations} = deployment;
  const template = spec?.template;
  const os = systemOf(template?.operatingSystem);
  const system = os && (template?.operatingSystem[os] as {distUpgradeOnBoot?: boolean; disableAutoUpdate?: boolean});
  const replicas = spec?.replicas ?? 0;
  const cloud = template?.cloud[provider as keyof typeof template.cloud];
  // Without machines their size does not matter.
  const lines = cloud && replicas > 0 ? (PROVIDER_FORMS[provider]?.nodes?.summary(cloud) ?? []) : [];
  const pairs = (values: Record<string, string> = {}): ReactNode =>
    Object.keys(values).length > 0 && <Labels values={values} />;
  const items: Property[] = [
    ['Name', replicas > 0 && (name || 'Autogenerated name')],
    ['Replicas', replicas],
    [
      'Operating System',
      os && (
        <SystemName key="os" system={os}>
          {OPERATING_SYSTEMS[os]}
        </SystemName>
      ),
    ],
    ['Operating System Profile', profileOf(deployment)],
    ['Upgrade system on the first boot', system?.distUpgradeOnBoot && 'Yes'],
    ['Disable system auto-update', system?.disableAutoUpdate && 'Yes'],
    ['CIDR', template?.network?.cidr],
    ['Gateway', template?.network?.gateway],
    ['DNS Servers', template?.network?.dns?.servers?.join(', ')],
    ['Min Replicas', spec?.minReplicas],
    ['Max Replicas', spec?.maxReplicas],
    ...toProperties(lines),
    ['Node Labels', pairs(template?.labels)],
    ['Node Taints', !!template?.taints?.length && <Taints taints={template.taints} />],
    ['Node Annotations', pairs(visibleAnnotations(template?.annotations, hidden))],
    ['Machine Deployment Annotations', pairs(visibleAnnotations(annotations, hidden))],
    ['Machine Deployment Labels', pairs(labels)],
  ];
  return <Properties label="Initial Nodes" items={items} />;
}
