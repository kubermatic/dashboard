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

import {useMutation} from '@tanstack/react-query';
import type {ReactNode} from 'react';
import {useForm, useWatch} from 'react-hook-form';
import {revokeClusterAdminTokenV2, revokeClusterViewerTokenV2, type Cluster} from '@/api/generated';
import {FormDialog} from '@/components/form-dialog';
import {CheckField} from '@/components/form-fields';
import {notify} from '@/lib/notify';

interface RevokeTokenDialogProps {
  projectId: string;
  cluster: Cluster;
  onClose: () => void;
}

export function RevokeTokenDialog({projectId, cluster, onClose}: RevokeTokenDialogProps): ReactNode {
  const {control, handleSubmit} = useForm({defaultValues: {admin: false, viewer: false}});
  const [admin, viewer] = useWatch({control, name: ['admin', 'viewer']});
  // The API wants an empty token. The generated types do not know that.
  const options = {
    path: {project_id: projectId, cluster_id: cluster.id!},
    body: {token: ''} as unknown as undefined,
    throwOnError: true,
  } as const;

  const revoke = useMutation({
    mutationFn: async ({admin, viewer}: {admin: boolean; viewer: boolean}) => {
      await Promise.all([admin && revokeClusterAdminTokenV2(options), viewer && revokeClusterViewerTokenV2(options)]);
    },
    onSuccess: (_, {admin, viewer}) => {
      if (admin) {
        notify.success(`Revoked the admin token from the ${cluster.name} cluster`);
      }
      if (viewer) {
        notify.success(`Revoked the viewer token from the ${cluster.name} cluster`);
      }
      onClose();
    },
  });

  return (
    <FormDialog
      title="Revoke Token"
      description={
        <>
          Choose the token you wish to revoke for <b>{cluster.name}</b> cluster
        </>
      }
      submitLabel="Revoke Token"
      destructive
      busy={revoke.isPending}
      unchanged={!admin && !viewer}
      onSubmit={handleSubmit(values => revoke.mutate(values))}
      onClose={onClose}
    >
      <CheckField control={control} name="admin" label="Revoke Admin Token" />
      <CheckField control={control} name="viewer" label="Revoke Viewer Token" />
    </FormDialog>
  );
}
