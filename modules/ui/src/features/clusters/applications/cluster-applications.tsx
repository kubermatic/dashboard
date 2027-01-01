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

import {Switch} from '@kubermatic/ui-kit';
import {useMutation, useQueryClient} from '@tanstack/react-query';
import {useState, type ReactNode} from 'react';
import {
  createApplicationInstallation,
  deleteApplicationInstallation,
  updateApplicationInstallation,
  type ApplicationInstallation,
  type Cluster,
} from '@/api/generated';
import {DeleteDialog} from '@/components/delete-dialog';
import {useClusterReady} from '@/data/clusters';
import {notify} from '@/lib/notify';
import {usePermission} from '@/lib/permissions';
import {ApplicationList} from './application-list';
import {applicationsKey, isSystem, useApplications} from './data';
import {EditApplicationDialog} from './dialogs';

interface Props {
  projectId: string;
  cluster: Cluster;
}

/** Applications that are installed in a cluster. */
export function ClusterApplications({projectId, cluster}: Props): ReactNode {
  const clusterId = cluster.id!;
  const path = {project_id: projectId, cluster_id: clusterId};
  const queryClient = useQueryClient();
  const can = usePermission(projectId);
  const ready = useClusterReady(projectId, cluster);
  const applications = useApplications(projectId, clusterId, ready);
  const [showSystem, setShowSystem] = useState(true);
  const [editing, setEditing] = useState<ApplicationInstallation>();
  const [deleting, setDeleting] = useState<ApplicationInstallation>();

  const pathOf = ({
    namespace = '',
    name = '',
  }: ApplicationInstallation): typeof path & {namespace: string; appinstall_name: string} => ({
    ...path,
    namespace,
    appinstall_name: name,
  });
  const refresh = (): unknown => queryClient.invalidateQueries({queryKey: applicationsKey(projectId, clusterId)});

  const add = useMutation({
    mutationFn: (application: ApplicationInstallation) =>
      createApplicationInstallation({path, body: application, throwOnError: true}),
    onSuccess: (_, {name}) => {
      notify.success(`Added the ${name} application to the ${cluster.name} cluster`);
      void refresh();
    },
  });
  const update = useMutation({
    mutationFn: (application: ApplicationInstallation) =>
      updateApplicationInstallation({path: pathOf(application), body: application, throwOnError: true}),
    onSuccess: (_, {name}) => {
      notify.success(`Updated the ${name} application`);
      void refresh();
      setEditing(undefined);
    },
  });

  const all = applications.data ?? [];
  return (
    <>
      <ApplicationList
        running
        offerSystem
        applications={showSystem ? all : all.filter(application => !isSystem(application))}
        installed={all}
        canEdit={can('clusters', 'edit')}
        blocked={ready ? undefined : 'The cluster is not running.'}
        toolbar={
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={showSystem} onCheckedChange={setShowSystem} />
            Show System Applications
          </label>
        }
        loading={applications.isPending}
        error={applications.data ? undefined : applications.error}
        onRetry={() => void applications.refetch()}
        emptyMessage="No applications added."
        adding={add.isPending}
        onAdd={(application, close) => add.mutate(application, {onSuccess: close})}
        onEdit={setEditing}
        onDelete={setDeleting}
      />
      {editing && (
        <EditApplicationDialog
          projectId={projectId}
          cluster={cluster}
          application={editing}
          others={all}
          busy={update.isPending}
          onSave={update.mutate}
          onClose={() => setEditing(undefined)}
        />
      )}
      {deleting && (
        <DeleteDialog
          title="Delete Application"
          description={
            <>
              Delete <b>{deleting.name}</b> application of <b>{cluster.name}</b> cluster permanently?
            </>
          }
          onDelete={() => deleteApplicationInstallation({path: pathOf(deleting), throwOnError: true})}
          success={`Deleting the ${deleting.name} application from the ${cluster.name} cluster`}
          invalidate={[applicationsKey(projectId, clusterId)]}
          onClose={() => setDeleting(undefined)}
        />
      )}
    </>
  );
}
