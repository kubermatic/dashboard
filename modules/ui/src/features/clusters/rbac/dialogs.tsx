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

import {zodResolver} from '@hookform/resolvers/zod';
import {useMutation, useQueryClient} from '@tanstack/react-query';
import {useEffect, type ReactNode} from 'react';
import {useForm, useWatch} from 'react-hook-form';
import {z} from 'zod';
import {createClusterServiceAccount, type Cluster, type ClusterServiceAccount} from '@/api/generated';
import {FormDialog} from '@/components/form-dialog';
import {CheckField, SelectField, TextField, toOptions} from '@/components/form-fields';
import {notify} from '@/lib/notify';
import {plainText, required, resourceName} from '@/lib/validation';
import {LookupField} from '../providers/lookup-field';
import {grant, rbacKeys, useClusterNamespaces, useClusterServiceAccounts, useRoles, type Kind} from './data';

interface DialogProps {
  projectId: string;
  cluster: Cluster;
  onClose: () => void;
}

const accountSchema = z.object({name: resourceName('Name'), namespace: required});

export function AddServiceAccountDialog({projectId, cluster, onClose}: DialogProps): ReactNode {
  const clusterId = cluster.id!;
  const queryClient = useQueryClient();
  const namespaces = useClusterNamespaces(projectId, clusterId);
  const {control, handleSubmit} = useForm({
    resolver: zodResolver(accountSchema),
    defaultValues: {name: '', namespace: ''},
    mode: 'onTouched',
  });
  const add = useMutation({
    mutationFn: (body: z.infer<typeof accountSchema>) =>
      createClusterServiceAccount({
        path: {project_id: projectId, cluster_id: clusterId},
        body,
        throwOnError: true,
      }),
    onSuccess: (_, {name}) => {
      notify.success(`Added the ${name} service account`);
      rbacKeys(projectId, clusterId).forEach(queryKey => void queryClient.invalidateQueries({queryKey}));
      onClose();
    },
  });
  return (
    <FormDialog
      title="Add Service Account"
      submitLabel="Add Service Account"
      busy={add.isPending}
      onSubmit={handleSubmit(values => add.mutate(values))}
      onClose={onClose}
    >
      <TextField control={control} name="name" label="Name" required />
      <LookupField
        control={control}
        name="namespace"
        label="Namespace"
        required
        lookup={{...namespaces, isFetching: namespaces.isPending}}
        options={toOptions(namespaces.data ?? [])}
      />
    </FormDialog>
  );
}

const TITLES: Record<Kind, string> = {
  ServiceAccount: 'Add Service Account Binding',
  User: 'Add User Binding',
  Group: 'Add Group Binding',
};

const SCOPES = toOptions(['Cluster', 'Namespace']);

const bindingSchema = (kind: Kind): z.ZodType<Binding, Binding> =>
  z
    .object({
      subject: {ServiceAccount: required, User: plainText('User Email'), Group: plainText('Group')}[kind],
      oidcGroup: z.boolean(),
      scope: z.string(),
      role: required,
      namespace: z.string(),
    })
    .refine(({scope, namespace}) => scope === 'Cluster' || !!namespace, {path: ['namespace'], message: 'Required'});

interface Binding {
  /** An email address, a group, or the ID of a service account. */
  subject: string;
  oidcGroup: boolean;
  scope: string;
  role: string;
  namespace: string;
}

/** Service accounts in different namespaces can have the same name. */
export const accountId = ({name, namespace}: ClusterServiceAccount): string => `${namespace}/${name}`;

interface AddBindingDialogProps extends DialogProps {
  kind: Kind;
  account?: ClusterServiceAccount;
}

/** Gives a role to a user, a group or a service account. */
export function AddBindingDialog({projectId, cluster, kind, account, onClose}: AddBindingDialogProps): ReactNode {
  const clusterId = cluster.id!;
  const queryClient = useQueryClient();
  const {control, handleSubmit, setValue} = useForm({
    resolver: zodResolver(bindingSchema(kind)),
    defaultValues: {
      subject: account ? accountId(account) : '',
      oidcGroup: true,
      scope: 'Cluster',
      role: '',
      namespace: '',
    },
    mode: 'onTouched',
  });
  const [scope, role] = useWatch({control, name: ['scope', 'role']});
  const namespaced = scope === 'Namespace';
  const accounts = useClusterServiceAccounts(projectId, clusterId, kind === 'ServiceAccount');
  const roles = useRoles(projectId, clusterId, namespaced);

  // Every scope has its own roles, and every role its own namespaces.
  useEffect(() => setValue('role', ''), [scope, setValue]);
  useEffect(() => setValue('namespace', ''), [role, setValue]);

  const add = useMutation({
    mutationFn: ({subject, oidcGroup, ...values}: Binding) => {
      const found = accounts.data?.find(item => accountId(item) === subject);
      return grant(
        projectId,
        clusterId,
        {
          kind,
          name: found?.name ?? subject,
          subjectNamespace: found?.namespace,
          role: values.role,
          namespace: namespaced ? values.namespace : undefined,
        },
        kind === 'Group' ? oidcGroup : undefined,
      );
    },
    onSuccess: (_, values) => {
      notify.success(
        kind === 'ServiceAccount'
          ? `Added binding to ${values.role}`
          : `Added the ${values.subject} ${namespaced ? 'binding' : 'cluster binding'}`,
      );
      rbacKeys(projectId, clusterId).forEach(queryKey => void queryClient.invalidateQueries({queryKey}));
      onClose();
    },
  });

  return (
    <FormDialog
      title={TITLES[kind]}
      submitLabel="Add Binding"
      submitId="km-add-binding-dialog-add-btn"
      busy={add.isPending}
      onSubmit={handleSubmit(values => add.mutate(values))}
      onClose={onClose}
    >
      {kind === 'User' && <TextField control={control} name="subject" label="User Email" required />}
      {kind === 'Group' && (
        <>
          <TextField control={control} name="subject" label="Group" required />
          <CheckField
            control={control}
            name="oidcGroup"
            id="km-add-binding-dialog-oidc-group"
            label="OIDC group"
            description="Adds the OIDC groups prefix configured for this cluster to the group name. Uncheck for non-OIDC groups."
          />
        </>
      )}
      {kind === 'ServiceAccount' && (
        <LookupField
          control={control}
          name="subject"
          label="Service Account"
          required
          lookup={{...accounts, isFetching: accounts.isPending}}
          options={(accounts.data ?? []).map(item => ({
            value: accountId(item),
            label: `${item.name} (Namespace: ${item.namespace})`,
          }))}
        />
      )}
      <SelectField control={control} name="scope" label="Scope" required options={SCOPES} />
      <LookupField
        control={control}
        name="role"
        label="Role"
        required
        lookup={{...roles, isFetching: roles.isPending}}
        options={toOptions((roles.data ?? []).map(({name}) => name ?? ''))}
      />
      {namespaced && (
        <SelectField
          control={control}
          name="namespace"
          label="Namespace"
          description={role ? undefined : 'Please select role first.'}
          required
          disabled={!role}
          options={toOptions(roles.data?.find(({name}) => name === role)?.namespace ?? [])}
        />
      )}
    </FormDialog>
  );
}
