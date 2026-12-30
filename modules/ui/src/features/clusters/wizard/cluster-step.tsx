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
import {Button, Field, Input, MultiCombobox, Section} from '@kubermatic/ui-kit';
import {ChevronDown, ChevronUp, Plus, Shuffle} from '@kubermatic/ui-kit/icons';
import {useId, useState, type ReactNode} from 'react';
import {useController, useFormContext, useFormState, useWatch} from 'react-hook-form';
import {SelectField, TextField, toOptions} from '@/components/form-fields';
import {useSshKeys} from '@/data/access';
import {AddSshKeyDialog} from '@/features/ssh-keys/page';
import type {Provider} from '@/lib/clusters';
import {usePermission} from '@/lib/permissions';
import {randomName} from '@/lib/random-name';
import {
  BackupFields,
  CsiField,
  DashboardField,
  KubeLbFields,
  KyvernoField,
  MlaFields,
  OpaField,
  SkipRouterField,
  SshKeyAgentField,
} from '../spec/feature-fields';
import {AnnotationsField, LabelsField} from '../spec/label-fields';
import {
  AllowedRangesFields,
  CidrFields,
  CiliumValuesFields,
  CniFields,
  DnsCacheField,
  EgressProxyFields,
  ExposeStrategyField,
  KonnectivityField,
  ProxyModeField,
} from '../spec/network-fields';
import type {SpecRules} from '../spec/rules';
import {AdmissionPluginFields, AuditFields, EncryptionFields} from '../spec/security-fields';
import type {SpecValues} from '../spec/values';
import type {WizardValues} from './request';

/** Fields that are not visible until the user asks for them. */
const ADVANCED: (keyof SpecValues)[] = [
  'apiServerRanges',
  'nodePortRanges',
  'podsV4',
  'podsV6',
  'servicesV4',
  'servicesV6',
  'maskV4',
  'maskV6',
  'httpProxy',
  'noProxy',
];

interface ClusterStepProps {
  projectId: string;
  provider: Provider;
  rules: SpecRules;
  versions: string[];
  /** Not for templates, they cannot contain a key. */
  encryption: boolean;
}

export function ClusterStep({projectId, provider, rules, versions, encryption}: ClusterStepProps): ReactNode {
  const {control, setValue} = useFormContext<WizardValues>();
  const version = useWatch({control, name: 'cluster.version'});
  // A template can have a version that is not offered any more.
  const offered = !version || versions.includes(version) ? versions : [version, ...versions];

  return (
    <>
      <Section title="Cluster">
        <Fields>
          <div className="flex items-start gap-2">
            <div className="flex-1">
              <TextField
                control={control}
                id="km-wizard-cluster-name-input"
                name="cluster.name"
                label="Name"
                description="At least 5 characters."
                required
              />
            </div>
            <Button
              variant="outline"
              size="icon"
              className="mt-5"
              aria-label="Generate name"
              onClick={() => setValue('cluster.name', randomName(), {shouldDirty: true, shouldValidate: true})}
            >
              <Shuffle />
            </Button>
          </div>
        </Fields>
      </Section>
      <Section title="Network Configuration">
        <Fields>
          <CniFields provider={provider} rules={rules} />
          <AdvancedNetwork rules={rules} />
        </Fields>
      </Section>
      {rules.sshKeys && (
        <Section title="SSH Keys">
          <Fields>
            <SshKeysField projectId={projectId} />
          </Fields>
        </Section>
      )}
      <Section title="Specification">
        <Fields>
          <SelectField
            control={control}
            name="cluster.version"
            label="Control Plane Version"
            required
            options={toOptions(offered)}
          />
          <Field label="Container Runtime" description="Containerd is the only supported container runtime.">
            <Input value="containerd" disabled readOnly />
          </Field>
          <AdmissionPluginFields rules={rules} version={version} />
          <AuditFields rules={rules} />
          {rules.backup && <BackupFields projectId={projectId} />}
          <CsiField rules={rules} />
          {encryption && <EncryptionFields />}
          {rules.kubelb.available && <KubeLbFields rules={rules} />}
          {rules.dashboard && <DashboardField />}
          <OpaField rules={rules} />
          {rules.kyverno && <KyvernoField />}
          {rules.mla && <MlaFields rules={rules} />}
          {rules.sshKeys && <SshKeyAgentField />}
          {rules.router && <SkipRouterField />}
          <LabelsField rules={rules} />
          <AnnotationsField rules={rules} />
        </Fields>
      </Section>
    </>
  );
}

const Fields = ({children}: {children: ReactNode}): ReactNode => (
  <div className="flex max-w-3xl flex-col gap-4">{children}</div>
);

function AdvancedNetwork({rules}: {rules: SpecRules}): ReactNode {
  const [isOpen, setOpen] = useState(false);
  const {errors} = useFormState<WizardValues>();
  const hasErrors = ADVANCED.some(field => errors.cluster?.[field]);
  const id = useId();
  const shown = isOpen || hasErrors;
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        className="w-fit"
        aria-expanded={shown}
        aria-controls={id}
        onClick={() => setOpen(!shown)}
      >
        {shown ? <ChevronUp /> : <ChevronDown />}
        Advanced Network Configuration
      </Button>
      <div id={id} hidden={!shown}>
        {shown && (
          <div className="flex flex-col gap-4">
            <ProxyModeField />
            <ExposeStrategyField />
            <AllowedRangesFields rules={rules} />
            <CidrFields />
            <DnsCacheField />
            <KonnectivityField locked />
            <CiliumValuesFields />
            <EgressProxyFields />
          </div>
        )}
      </div>
    </>
  );
}

function SshKeysField({projectId}: {projectId: string}): ReactNode {
  const {control} = useFormContext<WizardValues>();
  const {field} = useController({control, name: 'sshKeys'});
  const can = usePermission(projectId);
  const keys = useSshKeys(projectId);
  const [adding, setAdding] = useState(false);
  // The keys of a template may be deleted by now, and a new one may not be in the list yet.
  const all = [...(keys.data ?? []), ...field.value.filter(({id}) => !keys.data?.some(key => key.id === id))];
  return (
    <>
      <Field label="SSH Keys" description={keys.data?.length === 0 && 'You have no SSH keys.'}>
        <div id="keys">
          <MultiCombobox
            aria-label="SSH Keys"
            options={all.map(({id = '', name = ''}) => ({value: id, label: name}))}
            value={field.value.map(({id = ''}) => id)}
            onValueChange={ids => field.onChange(all.filter(({id = ''}) => ids.includes(id)))}
            loading={keys.isPending}
            placeholder="Select SSH keys..."
          />
        </div>
      </Field>
      {can('sshkeys', 'create') && (
        <Button variant="outline" size="sm" className="w-fit" onClick={() => setAdding(true)}>
          <Plus />
          Add SSH Key
        </Button>
      )}
      {adding && (
        <AddSshKeyDialog
          projectId={projectId}
          onAdded={key => field.onChange([...field.value, key])}
          onClose={() => setAdding(false)}
        />
      )}
    </>
  );
}
