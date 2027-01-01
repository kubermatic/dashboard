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

import {Button, Section, Table, TableBody, TableCell, TableHead, TableHeader, TableRow} from '@kubermatic/ui-kit';
import {Plus, Trash2} from '@kubermatic/ui-kit/icons';
import {zodResolver} from '@hookform/resolvers/zod';
import {useMutation, useQueryClient} from '@tanstack/react-query';
import {useState, type ReactNode} from 'react';
import {useFieldArray, useForm} from 'react-hook-form';
import {z} from 'zod';
import {patchClusterV2, type Cluster} from '@/api/generated';
import {PageAction} from '@/components/action-button';
import {FormDialog} from '@/components/form-dialog';
import {TextField} from '@/components/form-fields';
import {clusterKey} from '@/data/clusters';
import {notify} from '@/lib/notify';
import {NO_PERMISSION} from '@/lib/permissions';
import {required} from '@/lib/validation';

const INVALID = 'Pattern is not valid.';
const IP = String.raw`(\d{1,3}\.){3}\d{1,3}`;
const schema = z.object({
  networks: z.array(
    z.object({
      cidr: required.regex(new RegExp(String.raw`^${IP}/([0-9]|[1-2][0-9]|3[0-2])$`), INVALID),
      dnsServers: required.regex(new RegExp(String.raw`^${IP}(\s*,\s*${IP})*$`), INVALID),
      gateway: required.regex(new RegExp(`^${IP}$`), INVALID),
    }),
  ),
});
const EMPTY = {cidr: '', dnsServers: '', gateway: ''};

interface MachineNetworksProps {
  projectId: string;
  cluster: Cluster;
  running: boolean;
  canEdit: boolean;
}

/** Address ranges for machines. Only for clusters that were created with some. */
export function MachineNetworks({projectId, cluster, running, canEdit}: MachineNetworksProps): ReactNode {
  const [adding, setAdding] = useState(false);
  return (
    <Section
      title="Machine Networks"
      actions={
        !cluster.spec?.cloud?.bringyourown && (
          <PageAction
            label="Add Machine Network"
            icon={<Plus />}
            secondary
            allowed={canEdit && running}
            reason={canEdit ? 'The cluster is not running.' : NO_PERMISSION}
            onClick={() => setAdding(true)}
          />
        )
      }
    >
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Number</TableHead>
            <TableHead>CIDR</TableHead>
            <TableHead>DNS Servers</TableHead>
            <TableHead>Gateway</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {cluster.spec?.machineNetworks?.map(({cidr, dnsServers, gateway}, i) => (
            <TableRow key={i}>
              <TableCell>{i + 1}</TableCell>
              <TableCell>{cidr}</TableCell>
              <TableCell>{dnsServers?.join(', ')}</TableCell>
              <TableCell>{gateway}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {adding && <AddDialog projectId={projectId} cluster={cluster} onClose={() => setAdding(false)} />}
    </Section>
  );
}

function AddDialog(props: {projectId: string; cluster: Cluster; onClose: () => void}): ReactNode {
  const {projectId, cluster, onClose} = props;
  const queryClient = useQueryClient();
  const {control, handleSubmit} = useForm({
    resolver: zodResolver(schema),
    defaultValues: {networks: [EMPTY]},
    mode: 'onTouched',
  });
  const {fields, append, remove} = useFieldArray({control, name: 'networks'});

  const add = useMutation({
    mutationFn: ({networks}: z.infer<typeof schema>) =>
      patchClusterV2({
        path: {project_id: projectId, cluster_id: cluster.id!},
        body: {
          spec: {
            // A patch replaces the whole list.
            machineNetworks: [
              ...(cluster.spec?.machineNetworks ?? []),
              ...networks.map(network => ({
                ...network,
                dnsServers: network.dnsServers.split(',').map(ip => ip.trim()),
              })),
            ],
          },
        },
        throwOnError: true,
      }),
    onSuccess: (_, {networks}) => {
      notify.success(`Added the machine network${networks.length > 1 ? 's' : ''} for the ${cluster.name} cluster`);
      void queryClient.invalidateQueries({queryKey: clusterKey(projectId, cluster.id)});
      onClose();
    },
  });

  return (
    <FormDialog
      title="Add Machine Networks"
      description="Address ranges to pick worker addresses from."
      submitLabel="Add Machine Network"
      busy={add.isPending}
      onSubmit={handleSubmit(values => add.mutate(values))}
      onClose={onClose}
    >
      {fields.map((field, i) => (
        <fieldset key={field.id} className="flex min-w-0 flex-col gap-4 border-b pb-4">
          <legend className="mb-2 text-sm font-medium">Network {i + 1}</legend>
          <TextField
            control={control}
            name={`networks.${i}.cidr`}
            label="CIDR Range"
            description="Example: 196.44.198.32/29"
            required
          />
          <TextField
            control={control}
            name={`networks.${i}.dnsServers`}
            label="DNS Servers"
            description="DNS Servers separated with commas, example: 8.8.8.8, 8.8.8.4"
            required
          />
          <TextField
            control={control}
            name={`networks.${i}.gateway`}
            label="Gateway"
            description="Example: 10.0.0.1"
            required
          />
          {fields.length > 1 && (
            <Button type="button" variant="ghost" size="sm" className="w-fit" onClick={() => remove(i)}>
              <Trash2 />
              Remove Network {i + 1}
            </Button>
          )}
        </fieldset>
      ))}
      <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => append(EMPTY)}>
        <Plus />
        Add Another Network
      </Button>
    </FormDialog>
  );
}
