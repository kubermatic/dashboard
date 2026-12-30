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

import {Field, Input} from '@kubermatic/ui-kit';
import {zodResolver} from '@hookform/resolvers/zod';
import {useMutation, useQueryClient} from '@tanstack/react-query';
import type {ReactNode} from 'react';
import {useForm} from 'react-hook-form';
import {z} from 'zod';
import {setAdmin, type Admin} from '@/api/generated';
import {FormDialog} from '@/components/form-dialog';
import {notify} from '@/lib/notify';
import {required} from '@/lib/validation';
import {ACCOUNTS, ADMINS} from './users';

// The pattern of the browser. Unlike the default, it accepts addresses such as admin@localhost.
const schema = z.object({email: required.pipe(z.email({pattern: z.regexes.html5Email, error: 'Invalid email'}))});

interface AddUserDialogProps {
  title: string;
  inputId?: string;
  submitId?: string;
  /** What the user gets. */
  role: Pick<Admin, 'isAdmin' | 'isGlobalViewer'>;
  /** Names the role in the message, for example "admin". */
  group: string;
  onClose: () => void;
}

/** Gives a role to an existing user. */
export function AddUserDialog({title, inputId, submitId, role, group, onClose}: AddUserDialogProps): ReactNode {
  const queryClient = useQueryClient();
  const form = useForm({resolver: zodResolver(schema), defaultValues: {email: ''}, mode: 'onTouched'});
  const add = useMutation({
    mutationFn: async ({email}: z.infer<typeof schema>) =>
      (await setAdmin({body: {email, ...role}, throwOnError: true})).data as Admin,
    onSuccess: ({name, email}) => {
      notify.success(`Added the ${name || email} user to the ${group} group`);
      void queryClient.invalidateQueries({queryKey: ADMINS});
      void queryClient.invalidateQueries({queryKey: ACCOUNTS});
      onClose();
    },
  });
  return (
    <FormDialog
      title={title}
      submitLabel={title}
      submitId={submitId}
      busy={add.isPending}
      onSubmit={form.handleSubmit(values => add.mutate(values))}
      onClose={onClose}
    >
      <Field label="Email" required error={form.formState.errors.email?.message}>
        <Input id={inputId} type="email" autoComplete="off" {...form.register('email')} />
      </Field>
    </FormDialog>
  );
}
