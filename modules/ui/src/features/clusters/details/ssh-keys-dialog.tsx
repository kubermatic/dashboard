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
  Button,
  Combobox,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Field,
  Spinner,
} from '@kubermatic/ui-kit';
import {Plus, Trash2} from '@kubermatic/ui-kit/icons';
import {useMutation, useQueryClient} from '@tanstack/react-query';
import {useState, type ReactNode} from 'react';
import {assignSshKeyToClusterV2, type Cluster, type SshKey} from '@/api/generated';
import {client} from '@/api/generated/client.gen';
import {RowAction} from '@/components/action-button';
import {DeleteDialog} from '@/components/delete-dialog';
import {useSshKeys} from '@/data/access';
import {AddSshKeyDialog} from '@/features/ssh-keys/page';
import {notify} from '@/lib/notify';
import {usePermission} from '@/lib/permissions';
import {clusterSshKeysKey, useClusterSshKeys} from './data';

interface ClusterSshKeysDialogProps {
  projectId: string;
  cluster: Cluster;
  onClose: () => void;
}

export function ClusterSshKeysDialog({projectId, cluster, onClose}: ClusterSshKeysDialogProps): ReactNode {
  const clusterId = cluster.id!;
  const path = {project_id: projectId, cluster_id: clusterId};
  const queryClient = useQueryClient();
  const can = usePermission(projectId);
  const assigned = useClusterSshKeys(projectId, clusterId);
  const all = useSshKeys(projectId);
  const [creating, setCreating] = useState(false);
  const [removing, setRemoving] = useState<SshKey>();

  const keys = (assigned.data ?? []).toSorted((a, b) => (a.name ?? '').localeCompare(b.name ?? ''));
  const available = (all.data ?? []).filter(({id}) => !keys.some(key => key.id === id));

  const assign = useMutation({
    mutationFn: (sshKey: SshKey) => assignSshKeyToClusterV2({path: {...path, key_id: sshKey.id!}, throwOnError: true}),
    onSuccess: (_, sshKey) => notify.success(`Added the ${sshKey.name} SSH key to the ${cluster.name} cluster`),
    onSettled: () => queryClient.invalidateQueries({queryKey: clusterSshKeysKey(projectId, clusterId)}),
  });

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Manage SSH Keys</DialogTitle>
          <DialogDescription>
            Manage SSH keys of <b>{cluster.name}</b> cluster
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="flex flex-col gap-4">
          <Field
            label="Add existing SSH key"
            description={
              available.length
                ? "Select one of the existing project's SSH keys to add to this cluster."
                : 'This project does not have any more SSH keys that could be added.'
            }
          >
            <Combobox
              options={available.map(({id = '', name = ''}) => ({value: id, label: name}))}
              value={null}
              disabled={available.length === 0 || assign.isPending}
              onValueChange={id => {
                const sshKey = available.find(key => key.id === id);
                if (sshKey) {
                  assign.mutate(sshKey);
                }
              }}
            />
          </Field>
          {can('sshkeys', 'create') && (
            <Button variant="outline" size="sm" className="w-fit" onClick={() => setCreating(true)}>
              <Plus />
              Add SSH Key to the Project
            </Button>
          )}
          {assigned.isPending ? (
            <Spinner label="Loading SSH keys" />
          ) : keys.length === 0 ? (
            <p className="text-sm text-muted-foreground">No assigned keys</p>
          ) : (
            <ul aria-label="SSH keys of the cluster" className="divide-y rounded-md border">
              {keys.map(sshKey => (
                <li key={sshKey.id} className="flex items-center justify-between gap-2 px-3 py-1 text-sm">
                  <span className="min-w-0 break-words">{sshKey.name}</span>
                  <RowAction
                    id={`km-delete-sshkey-${sshKey.name}`}
                    label={`Remove SSH key ${sshKey.name}`}
                    icon={<Trash2 />}
                    allowed={can('sshkeys', 'delete')}
                    onClick={() => setRemoving(sshKey)}
                  />
                </li>
              ))}
            </ul>
          )}
        </DialogBody>
        {creating && (
          <AddSshKeyDialog
            projectId={projectId}
            onAdded={sshKey => assign.mutate(sshKey)}
            onClose={() => setCreating(false)}
          />
        )}
        {removing && (
          <DeleteDialog
            title="Remove SSH Key"
            description={
              <>
                Remove <b>{removing.name}</b> SSH key from <b>{cluster.name}</b> cluster?
              </>
            }
            confirmLabel="Remove"
            // The generated function has a wrong address, without the version of the API.
            onDelete={() =>
              client.delete({
                url: '/api/v2/projects/{project_id}/clusters/{cluster_id}/sshkeys/{key_id}',
                path: {...path, key_id: removing.id!},
                throwOnError: true,
              })
            }
            success={`Removed the ${removing.name} SSH key from the ${cluster.name} cluster`}
            invalidate={[[...clusterSshKeysKey(projectId, clusterId)]]}
            onClose={() => setRemoving(undefined)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
