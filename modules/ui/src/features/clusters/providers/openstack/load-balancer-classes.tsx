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
import {zodResolver} from '@hookform/resolvers/zod';
import {useState, type ReactNode} from 'react';
import {useForm, useFormContext, useWatch} from 'react-hook-form';
import {z} from 'zod';
import type {OpenstackNetwork, OpenstackSubnet} from '@/api/generated';
import {RowAction} from '@/components/action-button';
import {FormDialog} from '@/components/form-dialog';
import {TextField} from '@/components/form-fields';
import {required} from '@/lib/validation';
import {sortBy} from '../cloud';
import {FieldGroup} from '../form-parts';
import {LookupField} from '../lookup-field';
import type {ClusterValues, LoadBalancerClassValue} from './cluster-values';
import {useHasCredentials, useMemberSubnets, useNetworks, useSubnets} from './lookups';

const LABELS: Record<keyof LoadBalancerClassValue['config'], string> = {
  floatingNetworkID: 'Floating Network ID',
  floatingSubnetID: 'Floating Subnet ID',
  floatingSubnet: 'Floating Subnet Name',
  floatingSubnetTags: 'Floating Subnet Tags',
  networkID: 'Network ID',
  subnetID: 'Subnet ID',
  memberSubnetID: 'Member Subnet ID',
};

export function LoadBalancerClasses(): ReactNode {
  const {control, setValue} = useFormContext<{cloud: ClusterValues}>();
  const classes = useWatch({control, name: 'cloud.loadBalancerClasses'});
  const hasCredentials = useHasCredentials();
  const [isAdding, setIsAdding] = useState(false);
  return (
    <FieldGroup
      title="Load Balancer Classes"
      description="Set up Load Balancer Classes for this Cluster. This can be used to configure multiple classes with different floating networks and subnets, etc."
    >
      {classes.length > 0 && (
        <ul className="flex flex-col gap-2">
          {classes.map(({name, config}) => (
            <li key={name} className="flex items-start justify-between gap-2 rounded-md border px-3 py-2">
              <div className="min-w-0 text-sm break-words">
                <p className="font-medium">{name}</p>
                {Object.entries(LABELS).map(([key, label]) => {
                  const value = config[key as keyof typeof LABELS];
                  return (
                    value && (
                      <p key={key} className="text-muted-foreground">
                        {label}: {value}
                      </p>
                    )
                  );
                })}
              </div>
              <RowAction
                label={`Remove class ${name}`}
                icon={<Trash2 />}
                allowed
                onClick={() =>
                  setValue(
                    'cloud.loadBalancerClasses',
                    classes.filter(other => other.name !== name),
                  )
                }
              />
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-col items-start gap-1">
        <Button type="button" variant="outline" size="sm" disabled={!hasCredentials} onClick={() => setIsAdding(true)}>
          <Plus />
          Add Load Balancer Class
        </Button>
        {!hasCredentials && <p className="text-xs text-muted-foreground">Please enter your credentials first.</p>}
      </div>
      {isAdding && (
        <ClassDialog
          names={classes.map(({name}) => name)}
          onAdd={added => setValue('cloud.loadBalancerClasses', [...classes, added])}
          onClose={() => setIsAdding(false)}
        />
      )}
    </FieldGroup>
  );
}

const toItem = ({id = '', name}: OpenstackNetwork) => ({value: id, label: name ? `${name} (${id})` : id});
const toItems = (list?: (OpenstackNetwork | OpenstackSubnet)[]) => sortBy(list, ({name}) => name).map(toItem);

interface ClassDialogProps {
  names: string[];
  onAdd: (added: LoadBalancerClassValue) => void;
  onClose: () => void;
}

function ClassDialog({names, onAdd, onClose}: ClassDialogProps): ReactNode {
  const schema = z.object({
    name: required.refine(name => !names.includes(name), 'Name must be unique.'),
    floatingNetworkID: z.string(),
    floatingSubnetID: z.string(),
    floatingSubnetTags: z.array(z.string()),
    networkID: z.string(),
    subnetID: z.string(),
    memberSubnetID: z.string(),
  });
  const {control, handleSubmit} = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      name: '',
      floatingNetworkID: '',
      floatingSubnetID: '',
      floatingSubnetTags: [],
      networkID: '',
      subnetID: '',
      memberSubnetID: '',
    },
  });
  const [floatingNetworkID, networkID] = useWatch({control, name: ['floatingNetworkID', 'networkID']});
  const networks = useNetworks();
  const floatingSubnets = useSubnets(floatingNetworkID);
  const subnets = useSubnets(networkID);
  const memberSubnets = useMemberSubnets(networkID);
  const tags = [...new Set(floatingSubnets.data?.flatMap(subnet => subnet.tags ?? []))].sort();

  const submit = handleSubmit(({name, floatingSubnetTags, ...ids}) => {
    const subnet = floatingSubnets.data?.find(({id}) => id === ids.floatingSubnetID);
    const config = {...ids, floatingSubnet: subnet?.name, floatingSubnetTags: floatingSubnetTags.join(',')};
    onAdd({name, config: Object.fromEntries(Object.entries(config).filter(([, value]) => value))});
    onClose();
  });
  const floatingHint = floatingNetworkID ? '' : 'Select a floating network first. ';
  const networkHint = networkID ? '' : 'Select a network first. ';
  return (
    <FormDialog
      title="Add Load Balancer Class"
      submitLabel="Add Class"
      busy={false}
      onSubmit={event => {
        // React passes the event on to the form around the dialog.
        event.stopPropagation();
        void submit(event);
      }}
      onClose={onClose}
    >
      <TextField
        control={control}
        name="name"
        label="Class Name"
        description="Unique name for this load balancer class."
        required
      />
      <LookupField
        control={control}
        name="floatingNetworkID"
        label="Floating Network"
        description="The floating network for external access."
        lookup={networks}
        options={toItems(networks.data?.filter(({external}) => external))}
      />
      <LookupField
        control={control}
        name="floatingSubnetID"
        label="Floating Subnet"
        description={`${floatingHint}The subnet for floating IPs.`}
        disabled={!floatingNetworkID}
        lookup={floatingSubnets}
        options={toItems(floatingSubnets.data)}
        fallback=""
      />
      <LookupField
        control={control}
        name="floatingSubnetTags"
        label="Floating Subnet Tags"
        description={`${floatingHint}Floating IPs come from subnets with these tags.`}
        disabled={!floatingNetworkID}
        multiple
        lookup={floatingSubnets}
        options={tags.map(tag => ({value: tag, label: tag}))}
        fallback=""
      />
      <LookupField
        control={control}
        name="networkID"
        label="Network"
        description="Internal network for the load balancer."
        lookup={networks}
        options={toItems(networks.data?.filter(({external}) => !external))}
      />
      <LookupField
        control={control}
        name="subnetID"
        label="Subnet"
        description={`${networkHint}Subnet for the load balancer.`}
        disabled={!networkID}
        lookup={subnets}
        options={toItems(subnets.data)}
        fallback=""
      />
      <LookupField
        control={control}
        name="memberSubnetID"
        label="Member Subnet"
        description={`${networkHint}Subnet where load balancer members are located.`}
        disabled={!networkID}
        lookup={memberSubnets}
        options={toItems(memberSubnets.data)}
        fallback=""
      />
    </FormDialog>
  );
}
