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

import {Alert, DescriptionItem, DescriptionList, RadioGroup, RadioGroupItem} from '@kubermatic/ui-kit';
import {zodResolver} from '@hookform/resolvers/zod';
import {useMutation, useQueryClient} from '@tanstack/react-query';
import {useEffect, type ReactNode} from 'react';
import {FormProvider, useController, useForm, useWatch, type FieldValues, type UseFormReturn} from 'react-hook-form';
import {
  createExternalClusterMachineDeployment,
  listAksNodeVersionsNoCredentials,
  listAksvmSizesNoCredentials,
  listEksInstanceTypesNoCredentials,
  listEksNodeRolesNoCredentials,
  listEksSubnetsNoCredentials,
  listGkeClusterDiskTypes,
  listGkeClusterSizes,
  type AksvmSize,
  type EksInstanceType,
  type EksNodeRole,
  type EksSubnet,
  type ExternalCluster,
  type ExternalClusterMachineDeployment,
  type GcpMachineSize,
  type GkeDiskType,
  type MasterVersion,
} from '@/api/generated';
import {FormDialog} from '@/components/form-dialog';
import {NumberField, toOptions} from '@/components/form-fields';
import {getExternalProvider} from '@/lib/clusters';
import {notify} from '@/lib/notify';
import {integer, required, resourceName} from '@/lib/validation';
import {useLookup} from '../providers/cloud';
import {LookupField, sizeLabel} from '../providers/lookup-field';
import {externalClusterKey} from './data';
import {
  AksPoolFields,
  DEFAULTS,
  gkeDiskOptions,
  gkeSizeOptions,
  NameField,
  offered,
  ScalingFields,
  subnetOptions,
} from './details-fields';
import {
  aksPoolBody,
  eksPoolBody,
  gkeDiskSize,
  gkeName,
  gkePoolBody,
  MAX_NODES,
  NEW_POOL,
  oneOrMore,
  plainVersion,
  poolRules,
  schemaOf,
  scalingRules,
  type AksPoolValues,
  type EksPoolValues,
  type GkePoolValues,
  type Rules,
} from './requests';

interface PoolDialogProps {
  projectId: string;
  cluster: ExternalCluster;
  onClose: () => void;
}

/** Adds nodes to a cluster. The form depends on the provider. */
export function AddPoolDialog(props: PoolDialogProps): ReactNode {
  switch (getExternalProvider(props.cluster)) {
    case 'aks':
      return <AksDialog {...props} />;
    case 'eks':
      return <EksDialog {...props} />;
    case 'gke':
      return <GkeDialog {...props} />;
    default:
      return null;
  }
}

/** Loads options with the credentials of the cluster. */
function useClusterLookup<T, Extra extends object = object>(
  name: string,
  {projectId, cluster}: PoolDialogProps,
  load: (
    options: {path: {project_id: string; cluster_id: string}; signal: AbortSignal; throwOnError: true} & Extra,
  ) => Promise<{data: unknown}>,
  extra?: Extra,
) {
  const path = {project_id: projectId, cluster_id: cluster.id!};
  return useLookup<T>([name, path, extra], options => load({path, ...options, ...extra} as Parameters<typeof load>[0]));
}

interface PoolFormProps<T extends FieldValues> extends PoolDialogProps {
  title: string;
  form: UseFormReturn<T>;
  body: (values: T) => ExternalClusterMachineDeployment;
  children: ReactNode;
}

function PoolForm<T extends FieldValues>(props: PoolFormProps<T>): ReactNode {
  const {projectId, cluster, title, form, body, children, onClose} = props;
  const queryClient = useQueryClient();
  const add = useMutation({
    mutationFn: (values: T) =>
      createExternalClusterMachineDeployment({
        path: {project_id: projectId, cluster_id: cluster.id!},
        body: body(values),
        throwOnError: true,
      }),
    onSuccess: (_, {name}) => {
      notify.success(`Created the ${name} machine deployment`);
      void queryClient.invalidateQueries({queryKey: externalClusterKey(projectId, cluster.id)});
      onClose();
    },
  });
  return (
    <FormProvider {...form}>
      <FormDialog
        title={title}
        submitLabel={title}
        busy={add.isPending}
        onSubmit={form.handleSubmit(values => add.mutate(values))}
        onClose={onClose}
      >
        {children}
      </FormDialog>
    </FormProvider>
  );
}

/** What nodes take over from their cluster. */
function Inherited({items}: {items: [term: string, value?: string][]}): ReactNode {
  return (
    <DescriptionList>
      {items.map(([term, value]) => (
        <DescriptionItem key={term} term={term}>
          {value}
        </DescriptionItem>
      ))}
    </DescriptionList>
  );
}

const aksSchema = schemaOf<AksPoolValues>(values => ({...poolRules('', values), version: required}));

function AksDialog(props: PoolDialogProps): ReactNode {
  const form = useForm<AksPoolValues>({
    resolver: zodResolver(aksSchema),
    defaultValues: {...NEW_POOL, version: ''},
    mode: 'onTouched',
  });
  const sizes = useClusterLookup<AksvmSize[], {headers: {Location: string}}>(
    'aks-cluster-sizes',
    props,
    listAksvmSizesNoCredentials,
    {headers: {Location: props.cluster.cloud?.aks?.location ?? ''}},
  );
  const versions = useClusterLookup<MasterVersion[]>('aks-cluster-versions', props, listAksNodeVersionsNoCredentials);
  return (
    <PoolForm {...props} title="Add Node Pool" form={form} body={aksPoolBody}>
      <AksPoolFields prefix="" sizes={sizes} chooseMode />
      <LookupField
        control={form.control}
        name="version"
        label="Kubernetes Version"
        description="Select the kubernetes version."
        lookup={versions}
        options={toOptions((versions.data ?? []).map(({version = ''}) => version))}
        fallback={versions.data?.find(version => version.default)?.version ?? ''}
        required
      />
    </PoolForm>
  );
}

const eksSchema = schemaOf<EksPoolValues>(({minSize, maxSize}): Rules => ({
  name: resourceName('Name'),
  nodeRole: required,
  diskSize: integer(1),
  subnets: oneOrMore,
  desiredSize: integer(minSize ?? 1, maxSize ?? MAX_NODES),
  maxSize: integer(Math.max(minSize ?? 1, 1)),
  minSize: integer(1),
}));

const ARCHITECTURES: Record<string, {label: string; instanceType: string}> = {
  x86_64: {label: 'x86_64', instanceType: 't3.medium'},
  arm64: {label: 'ARM64', instanceType: 'a1.medium'},
};

function EksDialog(props: PoolDialogProps): ReactNode {
  const {spec} = props.cluster;
  const vpcId = spec?.eksclusterSpec?.vpcConfigRequest?.vpcId ?? '';
  const form = useForm<EksPoolValues>({
    resolver: zodResolver(eksSchema),
    defaultValues: {
      name: '',
      nodeRole: '',
      architecture: 'x86_64',
      instanceTypes: [],
      diskSize: 20,
      subnets: [],
      desiredSize: 1,
      maxSize: 1,
      minSize: 1,
    },
    mode: 'onTouched',
  });
  const {control, setValue} = form;
  const [architecture, instanceTypes] = useWatch({control, name: ['architecture', 'instanceTypes']});
  const {field: architectureField} = useController({control, name: 'architecture'});
  const roles = useClusterLookup<EksNodeRole[]>('eks-cluster-roles', props, listEksNodeRolesNoCredentials);
  const types = useClusterLookup<EksInstanceType[], {query: {architecture: string}}>(
    'eks-cluster-types',
    props,
    listEksInstanceTypesNoCredentials,
    {query: {architecture}},
  );
  const subnets = useClusterLookup<EksSubnet[], {headers: {VpcId: string}}>(
    'eks-cluster-subnets',
    props,
    listEksSubnetsNoCredentials,
    {headers: {VpcId: vpcId}},
  );

  // Every architecture has its own instance types, and a usual one.
  const available = types.data;
  useEffect(() => {
    if (available) {
      const {instanceType} = ARCHITECTURES[architecture]!;
      setValue('instanceTypes', available.some(({name}) => name === instanceType) ? [instanceType] : []);
    }
  }, [available, architecture, setValue]);

  return (
    <PoolForm {...props} title="Add Node Group" form={form} body={eksPoolBody}>
      <NameField of="machine deployment" />
      <Inherited
        items={[
          ['Kubernetes Version', plainVersion(spec?.version)],
          ['VPC', vpcId],
        ]}
      />
      <LookupField
        control={control}
        name="nodeRole"
        label="Node IAM Role"
        lookup={roles}
        options={(roles.data ?? []).map(({arn = '', roleName = ''}) => ({value: arn, label: roleName}))}
        required
      />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">Architecture</legend>
        <RadioGroup
          aria-label="Architecture"
          orientation="horizontal"
          value={architectureField.value}
          onValueChange={architectureField.onChange}
        >
          {Object.entries(ARCHITECTURES).map(([value, {label}]) => (
            <RadioGroupItem key={value} value={value}>
              {label}
            </RadioGroupItem>
          ))}
        </RadioGroup>
      </fieldset>
      <LookupField
        control={control}
        name="instanceTypes"
        label="Instance Types"
        description="Select the instance types for a node group."
        lookup={types}
        options={(available ?? []).map(({name = '', pretty_name: prettyName, vcpus, memory}) => ({
          value: name,
          label: sizeLabel(prettyName ?? name, vcpus, memory),
        }))}
        multiple
      />
      {instanceTypes.length > 1 && (
        <Alert tone="warning">
          Using instances with different resource sizes may affect the scaling of nodes, because Kubernetes Cluster
          Autoscaler assumes all the nodes within a node group have the same resources such as vCPU and memory.
        </Alert>
      )}
      <NumberField
        control={control}
        name="diskSize"
        label="Disk Size in GB"
        description="Enter the size of the attached EBS volume for each node."
        min={1}
        integer
        required
      />
      <LookupField
        control={control}
        name="subnets"
        label="Subnets"
        description="Select the subnets in your VPC where your nodes will run."
        lookup={subnets}
        options={subnetOptions(subnets.data)}
        multiple
        required
      />
      <NumberField
        control={control}
        name="desiredSize"
        label="Desired Size"
        description="Set the desired number of nodes that the group should launch with initially."
        min={1}
        integer
        required
      />
      <NumberField
        control={control}
        name="maxSize"
        label="Max Count"
        description="Set the maximum number of nodes that the group can scale out to."
        min={1}
        integer
        required
      />
      <NumberField
        control={control}
        name="minSize"
        label="Min Count"
        description="Set the minimum number of nodes that the group can scale in to"
        min={1}
        integer
        required
      />
    </PoolForm>
  );
}

const gkeSchema = schemaOf<GkePoolValues>(values => ({
  name: gkeName,
  diskSizeGb: gkeDiskSize,
  ...scalingRules('', values),
}));

function GkeDialog(props: PoolDialogProps): ReactNode {
  const version = plainVersion(props.cluster.spec?.version);
  const form = useForm<GkePoolValues>({
    resolver: zodResolver(gkeSchema),
    defaultValues: {
      name: '',
      machineType: '',
      diskType: '',
      diskSizeGb: 100,
      count: 1,
      autoscaling: false,
      maxCount: 5,
      minCount: 1,
    },
    mode: 'onTouched',
  });
  const {control} = form;
  const machines = useClusterLookup<GcpMachineSize[]>('gke-cluster-sizes', props, listGkeClusterSizes);
  const disks = useClusterLookup<GkeDiskType[]>('gke-cluster-disks', props, listGkeClusterDiskTypes);
  const machineOptions = gkeSizeOptions(machines.data);
  const diskOptions = gkeDiskOptions(disks.data);
  return (
    <PoolForm {...props} title="Add Node Pool" form={form} body={values => gkePoolBody(values, version)}>
      <NameField of="machine deployment" />
      <Inherited items={[['Kubernetes Version', version]]} />
      <LookupField
        control={control}
        name="machineType"
        label="Machine Type"
        description="Select vCPU cores and memory"
        lookup={machines}
        options={machineOptions}
        fallback={offered(DEFAULTS.gkeMachine, machineOptions)}
      />
      <LookupField
        control={control}
        name="diskType"
        label="Disk Type"
        description="SSD persistent disk is better for random IOPS or for streaming throughput with low latency."
        lookup={disks}
        options={diskOptions}
        fallback={offered(DEFAULTS.gkeDisk, diskOptions)}
      />
      <NumberField
        control={control}
        name="diskSizeGb"
        label="Disk Size (GB)"
        description="Boot disk size is permanent."
        min={10}
        max={65536}
        integer
        required
      />
      <ScalingFields prefix="" countLabel="Number of Replicas" />
    </PoolForm>
  );
}
