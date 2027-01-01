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

import {RadioGroup, RadioGroupItem, type KeyValuePair} from '@kubermatic/ui-kit';
import {useEffect, useId, type ReactNode} from 'react';
import {useFormContext, useWatch} from 'react-hook-form';
import {z} from 'zod';
import {
  listAwsSizesNoCredentialsV2,
  listAwsSubnetsNoCredentialsV2,
  listProjectAwsSecurityGroups,
  listProjectAwsSizes,
  listProjectAwsSubnets,
  listProjectAwsvpcs,
  type AwsCloudSpec,
  type AwsSecurityGroupList,
  type AwsSize,
  type AwsSubnet,
  type Awsvpc,
} from '@/api/generated';
import {CheckField, NumberField, SelectField, TextField, toOptions} from '@/components/form-fields';
import {tagErrors, toLabels, toPairs, toTexts} from '@/lib/labels';
import {integer, required} from '@/lib/validation';
import {sortBy, useCloud, useProviderOptions} from './cloud';
import {LookupField, PairsField, SuggestField, sizeLabel} from './lookup-field';
import {defineProvider} from './types';

const DISK_TYPES = ['standard', 'gp2', 'gp3', 'io1', 'io2', 'sc1', 'st1'];
const ARCHITECTURES = ['x64', 'arm64'];
const MIN_DISK_SIZE = 10;
const MAX_DISK_SIZE = 16_000;
const MIN_SPOT_PRICE = 0.0001;
const KEYS_URL = 'https://docs.aws.amazon.com/general/latest/gr/managing-aws-access-keys.html';
const ASSUME_ROLE_URL = 'https://docs.aws.amazon.com/STS/latest/APIReference/API_AssumeRole.html';
const EXTERNAL_ID_URL = 'https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_create_for-user_externalid.html';

const clusterSchema = z
  .object({
    accessKeyID: required,
    secretAccessKey: required,
    vpcID: required,
    useAssumeRole: z.boolean(),
    assumeRoleARN: z.string(),
    assumeRoleExternalID: z.string(),
    securityGroupID: z
      .string()
      .regex(/^(sg-(\w{8}|\w{17}))?$/, "The security group ID need to look similar to 'sg-a2c195ca'."),
    routeTableID: z
      .string()
      .regex(/^(rtb-(\w{8}|\w{17}))?$/, "The route table ID needs to look similar to 'rtb-0bd18f60'."),
    instanceProfileName: z.string(),
    roleARN: z.string(),
  })
  .superRefine((values, context) => {
    for (const name of ['assumeRoleARN', 'assumeRoleExternalID'] as const) {
      if (values.useAssumeRole && !values[name]) {
        context.addIssue({code: 'custom', path: [name], message: 'Required'});
      }
    }
  });

const nodeSchema = z
  .object({
    instanceType: required,
    diskSize: integer(MIN_DISK_SIZE, MAX_DISK_SIZE),
    volumeType: required,
    subnetID: required,
    /** Belongs to the subnet. */
    availabilityZone: z.string(),
    ami: z.string(),
    tags: z.custom<KeyValuePair[]>(pairs => !tagErrors(pairs as KeyValuePair[])),
    isSpotInstance: z.boolean(),
    spotInstanceMaxPrice: z.number().nullable(),
    spotInstancePersistentRequest: z.boolean(),
    assignPublicIP: z.boolean(),
    ebsVolumeEncrypted: z.boolean(),
  })
  .superRefine(({isSpotInstance, spotInstanceMaxPrice: price}, context) => {
    if (isSpotInstance && (price === null || price < MIN_SPOT_PRICE)) {
      const message = price === null ? 'Required' : `Minimum is ${MIN_SPOT_PRICE}.`;
      context.addIssue({code: 'custom', path: ['spotInstanceMaxPrice'], message});
    }
  });

type ClusterValues = z.infer<typeof clusterSchema>;
type NodeValues = z.infer<typeof nodeSchema>;

const Here = ({href}: {href: string}): ReactNode => (
  <a href={href} target="_blank" rel="noopener" className="underline">
    here
  </a>
);

/** With an assumed role both of its values are needed. */
function useCredentials() {
  const {accessKeyID, secretAccessKey, assumeRoleARN, assumeRoleExternalID} = useCloud<AwsCloudSpec>().spec;
  return {
    AccessKeyID: accessKeyID,
    SecretAccessKey: secretAccessKey,
    ...((assumeRoleARN || assumeRoleExternalID) && {
      AssumeRoleARN: assumeRoleARN,
      AssumeRoleExternalID: assumeRoleExternalID,
    }),
  };
}

const named = (name: string | undefined, id: string): string => (name ? `${name} (${id})` : id);

function ClusterFields(): ReactNode {
  const {control} = useFormContext<{cloud: ClusterValues}>();
  const {preset, dualStack} = useCloud();
  const useAssumeRole = useWatch({control, name: 'cloud.useAssumeRole'});
  const credentials = useCredentials();
  const complete = Object.values(credentials).every(Boolean);

  const vpcs = useProviderOptions<Awsvpc[]>('aws vpcs', {project: listProjectAwsvpcs, credentials, enabled: !preset});
  const securityGroups = useProviderOptions<AwsSecurityGroupList>('aws security groups', {
    project: listProjectAwsSecurityGroups,
    credentials,
    enabled: !preset,
  });
  const usable = sortBy(vpcs.data, ({name}) => name).filter(
    vpc => !dualStack || !!vpc.ipv6CidrBlockAssociationSet?.length,
  );

  const field = {control, disabled: !!preset};
  const needed = {...field, secret: true, required: !preset};
  return (
    <>
      <TextField
        {...needed}
        name="cloud.accessKeyID"
        label="Access Key ID"
        description={
          <>
            AWS Access Key with write access is required. You can create one <Here href={KEYS_URL} />.
          </>
        }
      />
      <TextField
        {...needed}
        name="cloud.secretAccessKey"
        label="Secret Access Key"
        description={
          <>
            AWS Secret Access Key with write access is required. You can create one <Here href={KEYS_URL} />.
          </>
        }
      />
      <CheckField {...field} name="cloud.useAssumeRole" label="Enable Assume Role" />
      {useAssumeRole && (
        <>
          <TextField
            {...needed}
            name="cloud.assumeRoleARN"
            label="AssumeRole ARN"
            description={
              <>
                Specify to use an assumed role to run the user cluster. More information can be found{' '}
                <Here href={ASSUME_ROLE_URL} />.
              </>
            }
          />
          <TextField
            {...needed}
            name="cloud.assumeRoleExternalID"
            label="AssumeRole External ID"
            description={
              <>
                Specify to use an external ID in combination with the assumed role. More information can be found{' '}
                <Here href={EXTERNAL_ID_URL} />.
              </>
            }
          />
        </>
      )}
      <LookupField
        {...field}
        name="cloud.vpcID"
        label="VPC"
        required={!preset}
        lookup={vpcs}
        options={usable.map(({vpcId = '', name}) => ({value: vpcId, label: named(name, vpcId)}))}
        fallback={usable.find(({isDefault}) => isDefault)?.vpcId ?? ''}
        description={
          preset || complete ? 'All worker nodes will be attached to this VPC.' : 'Please enter your credentials first.'
        }
      />
      <SuggestField
        {...field}
        name="cloud.securityGroupID"
        label="Security Group ID"
        lookup={securityGroups}
        options={sortBy(securityGroups.data?.ids, id => id)}
        description={
          'Specify to attach worker nodes to it, otherwise a new security group will be used.' +
          (preset || complete ? '' : ' Enter your credentials to load autocompletions.')
        }
      />
      <TextField
        {...field}
        name="cloud.routeTableID"
        label="Route Table ID"
        description="Specify to attach worker nodes to it, otherwise the default route table will be used."
      />
      <TextField
        {...field}
        name="cloud.instanceProfileName"
        label="Instance Profile Name"
        description="Specify to attach worker nodes to it, otherwise a new instance profile will be used."
      />
      <TextField
        {...field}
        name="cloud.roleARN"
        label="Control plane role (ARN)"
        description="Specify to use it to talk with the AWS API, otherwise a new role will be used."
      />
    </>
  );
}

function useSizes() {
  const {datacenter} = useCloud();
  return useProviderOptions<AwsSize[]>('aws sizes', {
    project: listProjectAwsSizes,
    cluster: listAwsSizesNoCredentialsV2,
    // They are the same for everyone in the region.
    headers: {Region: datacenter.spec?.aws?.region, Credential: undefined},
  });
}

/** Sizes of an architecture, the cheapest first. */
const sizesOf = (sizes: AwsSize[] | undefined, architecture: string): AwsSize[] =>
  sortBy(
    sortBy(sizes, ({name}) => name).filter(size => size.architecture === architecture),
    ({price}) => price,
  );

function NodeFields(): ReactNode {
  const {control, setValue} = useFormContext<{nodes: {cloud: NodeValues}}>();
  const {datacenter, spec, dualStack} = useCloud<AwsCloudSpec>();
  const [instanceType, subnetID, isSpotInstance] = useWatch({
    control,
    name: ['nodes.cloud.instanceType', 'nodes.cloud.subnetID', 'nodes.cloud.isSpotInstance'],
  });
  const architectureLabel = useId();
  const credentials = useCredentials();

  const sizes = useSizes();
  const architecture = sizes.data?.find(({name}) => name === instanceType)?.architecture ?? ARCHITECTURES[0]!;
  const offered = sizesOf(sizes.data, architecture);

  const subnets = useProviderOptions<AwsSubnet[]>('aws subnets', {
    project: listProjectAwsSubnets,
    cluster: listAwsSubnetsNoCredentialsV2,
    credentials: {...credentials, VPC: spec.vpcID},
    headers: {DatacenterName: datacenter.metadata?.name},
  });
  const usable = (subnets.data ?? []).filter(subnet => !dualStack || (subnet.ipv4cidr && subnet.ipv6cidr));
  const defaultSubnet = usable.find(subnet => subnet.isDefaultSubnet) ?? usable[0];

  const zone = usable.find(({id}) => id === subnetID)?.availability_zone;
  useEffect(() => {
    if (zone !== undefined) {
      setValue('nodes.cloud.availabilityZone', zone);
    }
  }, [zone, setValue]);

  return (
    <>
      <div className="flex flex-col gap-2">
        <span id={architectureLabel} className="text-sm font-medium">
          Architecture
        </span>
        <RadioGroup
          aria-labelledby={architectureLabel}
          orientation="horizontal"
          value={architecture}
          onValueChange={value =>
            setValue('nodes.cloud.instanceType', sizesOf(sizes.data, value as string)[0]?.name ?? '', {
              shouldDirty: true,
              shouldValidate: true,
            })
          }
        >
          {ARCHITECTURES.map(value => (
            <RadioGroupItem key={value} value={value} disabled={!sizesOf(sizes.data, value).length}>
              {value}
            </RadioGroupItem>
          ))}
        </RadioGroup>
      </div>
      <LookupField
        control={control}
        name="nodes.cloud.instanceType"
        label="Node Size"
        required
        lookup={sizes}
        options={sortBy(offered, ({gpus}) => (gpus ? 1 : 0)).map(({name = '', vcpus, memory, gpus, price}) => ({
          value: name,
          label: sizeLabel(
            name,
            vcpus,
            memory,
            gpus ? `${gpus} GPU` : undefined,
            price === undefined ? undefined : `$${price.toFixed(4)} per hour`,
          ),
          group: gpus ? 'GPU / Accelerated' : 'CPU / General',
        }))}
        fallback={offered[0]?.name}
      />
      <SelectField
        control={control}
        name="nodes.cloud.volumeType"
        label="Disk Type"
        required
        options={toOptions(DISK_TYPES)}
      />
      <NumberField
        control={control}
        name="nodes.cloud.diskSize"
        label="Disk Size in GB"
        required
        integer
        min={MIN_DISK_SIZE}
        max={MAX_DISK_SIZE}
      />
      <LookupField
        control={control}
        name="nodes.cloud.subnetID"
        label="Subnet ID & Availability Zone"
        required
        lookup={subnets}
        options={sortBy(usable, ({name}) => name).map(({id = '', name, availability_zone}) => ({
          value: id,
          label: named(name, id),
          group: availability_zone,
        }))}
        fallback={defaultSubnet?.id}
      />
      <TextField control={control} name="nodes.cloud.ami" label="AMI ID" />
      <CheckField
        control={control}
        name="nodes.cloud.isSpotInstance"
        id="isSpotInstance"
        label="Spot Instance"
        description="Indicates whether the created machine is an AWS EC2 Spot Instance or on-demand EC2 instance."
      />
      {isSpotInstance && (
        <>
          <NumberField
            control={control}
            name="nodes.cloud.spotInstanceMaxPrice"
            label="Spot Instance Max Price (in USD)"
            required
            min={MIN_SPOT_PRICE}
            description="Maximum price you are willing to pay per instance hour. Your instance runs when your maximum price is greater than the Spot Instance price."
          />
          <CheckField
            control={control}
            name="nodes.cloud.spotInstancePersistentRequest"
            id="spotInstancePersistentRequest"
            label="Spot Instance Persistent Request"
            description="Ensures that your request will be submitted every time your Spot Instance is terminated."
          />
        </>
      )}
      <CheckField control={control} name="nodes.cloud.assignPublicIP" id="assignPublicIP" label="Assign Public IP" />
      <CheckField
        control={control}
        name="nodes.cloud.ebsVolumeEncrypted"
        id="ebsVolumeEncrypted"
        label="EBS Volume Encryption"
      />
      <PairsField
        control={control}
        name="nodes.cloud.tags"
        label="Provider Tags"
        addLabel="Add Provider Tag"
        validate={tagErrors}
      />
    </>
  );
}

export const aws = defineProvider<'aws', ClusterValues, NodeValues>({
  cluster: {
    schema: clusterSchema,
    defaults: {
      accessKeyID: '',
      secretAccessKey: '',
      vpcID: '',
      useAssumeRole: false,
      assumeRoleARN: '',
      assumeRoleExternalID: '',
      securityGroupID: '',
      routeTableID: '',
      instanceProfileName: '',
      roleARN: '',
    },
    Fields: ClusterFields,
    toSpec: ({useAssumeRole, ...values}) => ({
      ...values,
      assumeRoleARN: useAssumeRole ? values.assumeRoleARN : '',
      assumeRoleExternalID: useAssumeRole ? values.assumeRoleExternalID : '',
    }),
    summary: spec => [
      ['Security Group ID', spec.securityGroupID],
      ['VPC ID', spec.vpcID],
      ['Route Table ID', spec.routeTableID],
      ['Instance Profile Name', spec.instanceProfileName],
      ['Control Plane Role (ARN)', spec.roleARN],
    ],
  },
  nodes: {
    schema: nodeSchema,
    defaults: spec => ({
      instanceType: spec?.instanceType ?? '',
      diskSize: spec?.diskSize ?? 25,
      volumeType: spec?.volumeType || DISK_TYPES[0]!,
      subnetID: spec?.subnetID ?? '',
      availabilityZone: spec?.availabilityZone ?? '',
      ami: spec?.ami ?? '',
      tags: toPairs(spec?.tags),
      isSpotInstance: spec?.isSpotInstance ?? false,
      spotInstanceMaxPrice: Number(spec?.spotInstanceMaxPrice) || null,
      spotInstancePersistentRequest: spec?.spotInstancePersistentRequest ?? false,
      assignPublicIP: spec?.assignPublicIP ?? false,
      ebsVolumeEncrypted: spec?.ebsVolumeEncrypted ?? false,
    }),
    Fields: NodeFields,
    toSpec: ({tags, spotInstanceMaxPrice, ...values}) => ({
      ...values,
      tags: toLabels(tags),
      spotInstanceMaxPrice: values.isSpotInstance ? `${spotInstanceMaxPrice ?? ''}` : '',
      spotInstancePersistentRequest: values.isSpotInstance && values.spotInstancePersistentRequest,
    }),
    summary: spec => [
      ['Instance Type', spec.instanceType],
      ['Disk Size', spec.diskSize && `${spec.diskSize} GB`],
      ['Volume Type', spec.volumeType],
      ['Subnet ID', spec.subnetID],
      ['Availability Zone', spec.availabilityZone],
      ['AMI ID', spec.ami],
      ['Spot Instance Max Price', spec.spotInstanceMaxPrice && `$${spec.spotInstanceMaxPrice}`],
      ['Spot Instance', spec.isSpotInstance],
      ['Spot Instance Persistent Request', spec.spotInstancePersistentRequest],
      ['Assign Public IP', spec.assignPublicIP],
      ['EBS Volume Encryption', spec.ebsVolumeEncrypted],
      ['Provider Tags', toTexts(spec.tags)],
    ],
    useQuotaPayload: ({instanceType, diskSize}) => {
      const selected = useSizes().data?.find(({name}) => name === instanceType);
      return selected && {diskSizeGB: diskSize, awsSize: selected};
    },
  },
});
