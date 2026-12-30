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

import {ConfirmDialog} from '@kubermatic/ui-kit';
import {useMutation, useQueryClient, type QueryKey} from '@tanstack/react-query';
import type {ReactNode} from 'react';
import {notify} from '@/lib/notify';

interface DeleteDialogProps {
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  /** Sends the request. */
  onDelete: () => Promise<unknown>;
  /** Shown when the request was accepted. */
  success: string;
  /** The queries to load again afterwards. */
  invalidate: QueryKey[];
  /** Makes the user type this text, for things that are hard to restore. */
  verify?: string;
  onDeleted?: () => void;
  onClose: () => void;
  /** Extra options. */
  children?: ReactNode;
}

/** Asks before something is deleted, and deletes it. Render it only while it is open. */
export function DeleteDialog(props: DeleteDialogProps): ReactNode {
  const {title, description, confirmLabel = 'Delete', onDelete, success, invalidate, verify, children} = props;
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: onDelete,
    onSuccess: () => {
      notify.success(success);
      invalidate.forEach(queryKey => void queryClient.invalidateQueries({queryKey}));
      props.onClose();
      props.onDeleted?.();
    },
  });
  return (
    <ConfirmDialog
      open
      tone="destructive"
      title={title}
      description={description}
      confirmLabel={confirmLabel}
      busy={remove.isPending}
      verification={verify ? {value: verify} : undefined}
      onConfirm={() => remove.mutate()}
      onOpenChange={open => !open && !remove.isPending && props.onClose()}
    >
      {children}
    </ConfirmDialog>
  );
}
