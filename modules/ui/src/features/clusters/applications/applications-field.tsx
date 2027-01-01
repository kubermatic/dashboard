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

import {ConfirmDialog, ErrorState} from '@kubermatic/ui-kit';
import {useEffect, useState, type ReactNode} from 'react';
import type {Application, Cluster} from '@/api/generated';
import {ApplicationList} from './application-list';
import {idOf, isSystem, mergeApplications, useDefaultApplications} from './data';
import {EditApplicationDialog} from './dialogs';

interface ApplicationsFieldProps {
  projectId: string;
  /** Name of the datacenter. It decides which applications are installed by default. */
  datacenter: string;
  /** The spec so far. */
  cluster: Cluster;
  /**
   * Undefined until the default and enforced applications are known. The field then calls `onChange` with them. Set it
   * to undefined again when the datacenter changes. An empty list means that the user wants no applications.
   */
  value?: Application[];
  onChange: (applications: Application[]) => void;
  /** Applications to start with, for example from a cluster template. */
  initial?: Application[];
}

/** The applications for a new cluster. System applications are part of the value, but are not shown. */
export function ApplicationsField(props: ApplicationsFieldProps): ReactNode {
  const {projectId, datacenter, cluster, value, onChange, initial} = props;
  const [editing, setEditing] = useState<Application>();
  const [deleting, setDeleting] = useState<Application>();
  const {data: defaults, error, retry} = useDefaultApplications(datacenter);

  const isMissing = !value && !!defaults;
  useEffect(() => {
    if (isMissing) {
      // Nothing is installed yet, even if a template says so.
      const own = (initial ?? []).map(application => ({...application, creationTimestamp: undefined}));
      onChange(mergeApplications(own, defaults));
    }
  }, [isMissing, defaults, initial, onChange]);

  if (!value && error) {
    return <ErrorState error={error} onRetry={retry} />;
  }
  const applications = value ?? [];
  const replace = (old: Application, next: Application[]): void =>
    onChange(applications.flatMap(application => (idOf(application) === idOf(old) ? next : application)));

  return (
    <>
      <ApplicationList
        applications={applications.filter(application => !isSystem(application))}
        installed={applications}
        loading={!value}
        blocked={value ? undefined : 'The default applications are being loaded.'}
        emptyMessage="No application selected to install on cluster creation."
        onAdd={(application, close) => {
          onChange([...applications, application]);
          close();
        }}
        onEdit={setEditing}
        onDelete={setDeleting}
      />
      {editing && (
        <EditApplicationDialog
          projectId={projectId}
          cluster={cluster}
          application={editing}
          others={applications}
          busy={false}
          onSave={application => {
            replace(editing, [application]);
            setEditing(undefined);
          }}
          onClose={() => setEditing(undefined)}
        />
      )}
      {deleting && (
        <ConfirmDialog
          open
          tone="destructive"
          title="Delete Application"
          description={
            <>
              Delete <b>{deleting.name}</b> application?
            </>
          }
          confirmLabel="Delete"
          onConfirm={() => {
            replace(deleting, []);
            setDeleting(undefined);
          }}
          onOpenChange={open => !open && setDeleting(undefined)}
        />
      )}
    </>
  );
}
