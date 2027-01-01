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
import {Alert, Button, ErrorState, Section, Skeleton} from '@kubermatic/ui-kit';
import {useMutation, useQueryClient} from '@tanstack/react-query';
import {useCallback, useMemo, useState, type ReactNode} from 'react';
import {FormProvider, useController, useForm, type Control} from 'react-hook-form';
import {useNavigate} from 'react-router';
import {
  assignSshKeyToClusterV2,
  createClusterV2,
  type Application,
  type Cluster,
  type ClusterTemplate,
  type Datacenter,
  type SshKey,
} from '@/api/generated';
import type {Provider} from '@/lib/clusters';
import {notify} from '@/lib/notify';
import {ApplicationsField} from '../applications/applications-field';
import {mergeApplications, useDefaultApplications} from '../applications/data';
import {NodesFields, useNodeDefaults} from '../nodes/form';
import {PROVIDER_FORMS} from '../providers';
import {SaveClusterTemplateDialog} from '../save-template-dialog';
import {useSpecRules} from '../spec/data';
import {applyRules, templateRules, type SpecRules} from '../spec/rules';
import {ClusterStep} from './cluster-step';
import {useDefaultCluster, useMasterVersions} from './data';
import {
  MODES,
  templateApplications,
  templateCluster,
  toCreateCluster,
  wizardResolver,
  type WizardMode,
  type WizardValues,
} from './request';
import {CloudProvider, SettingsStep} from './settings-step';
import {StepFooter} from './step-footer';
import {ClusterSummary} from './summary';

/** Values that a step checks before the next one. */
const CHECKED: Record<string, 'cluster' | 'cloud' | 'nodes'> = {
  cluster: 'cluster',
  settings: 'cloud',
  'initial-nodes': 'nodes',
};

interface ClusterFormProps {
  projectId: string;
  provider: Provider;
  datacenter: Datacenter;
  mode: WizardMode;
  template?: ClusterTemplate;
  /** For the names of a cluster from a template, and its machines. */
  prefix: string;
  /** Nothing is shown in the step "provider", but the entries stay. */
  step: string;
  cancelTo: string;
  onBack?: () => void;
  onNext: () => void;
}

/** All steps after the choice of the datacenter. Loads the defaults first. */
export function ClusterForm(props: ClusterFormProps): ReactNode {
  const {projectId, provider, datacenter, template, prefix} = props;
  const name = datacenter.metadata?.name ?? '';
  const defaults = useDefaultCluster(provider, name, !template);
  const versions = useMasterVersions(provider).data;
  const rules = useSpecRules(datacenter, provider);
  const deployment = useMemo(
    () => template?.nodeDeployment && {...template.nodeDeployment, name: prefix},
    [template, prefix],
  );
  const nodes = useNodeDefaults({provider, datacenter, projectId, deployment});
  const applications = useDefaultApplications(name);
  const base = template ? templateCluster(template, prefix) : defaults.data;

  // The form keeps its first values. Later changes on the server must not reset it.
  const [initial, setInitial] = useState<InitialData>();
  if (!initial && base && versions && rules && nodes && applications.data) {
    const cluster = applyRules(base, template ? templateRules(rules) : rules, provider);
    // The generated type of a version is an object, but the API sends a string.
    const texts = versions.map(({version}) => String(version));
    const preferred = texts[versions.findIndex(version => version.default)] ?? '';
    setInitial({
      rules,
      versions: texts,
      values: {
        provider,
        datacenter: name,
        base,
        cluster: {...cluster, version: cluster.version || preferred},
        sshKeys: (template?.userSshKeys ?? []) as SshKey[],
        preset: '',
        cloud: PROVIDER_FORMS[provider]?.cluster.defaults ?? {},
        nodes,
        applications: mergeApplications(template ? templateApplications(template) : [], applications.data),
      },
    });
  }

  if (!initial) {
    if (props.step === 'provider') {
      return null;
    }
    return applications.error ? (
      <ErrorState error={applications.error} onRetry={applications.retry} />
    ) : (
      <Skeleton role="status" aria-label="Loading" className="h-96 w-full" />
    );
  }
  return <Steps {...props} {...initial} />;
}

interface InitialData {
  rules: SpecRules;
  versions: string[];
  values: WizardValues;
}

type StepsProps = ClusterFormProps & InitialData;

function Steps(props: StepsProps): ReactNode {
  const {projectId, provider, datacenter, mode, step, rules, versions, values, cancelTo, onBack, onNext} = props;
  const [resolver] = useState(() => wizardResolver(provider, rules));
  const [failedStep, setFailedStep] = useState('');
  // After "Next" has shown errors, each one goes as soon as its field is right.
  const form = useForm<WizardValues>({resolver, defaultValues: values, mode: failedStep ? 'all' : 'onTouched'});
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  // Saving a template creates no machines.
  const createsCluster = !MODES[mode].savesTemplate;

  const next = async (): Promise<void> => {
    const checked = CHECKED[step];
    const isValid = !checked || (await form.trigger(checked, {shouldFocus: true}));
    setFailedStep(isValid ? '' : step);
    if (isValid) {
      onNext();
    }
  };

  if (step === 'provider') {
    return null;
  }
  return (
    <FormProvider {...form}>
      <CloudProvider projectId={projectId} provider={provider} datacenter={datacenter}>
        {step === 'cluster' && (
          <ClusterStep
            projectId={projectId}
            provider={provider}
            rules={rules}
            versions={versions}
            encryption={!props.template && createsCluster}
          />
        )}
        {step === 'settings' && <SettingsStep projectId={projectId} provider={provider} datacenter={datacenter} />}
        {step === 'initial-nodes' && (
          <Section title="Initial Nodes">
            <div className="flex max-w-3xl flex-col gap-4">
              {quotaExceeded && (
                <Alert tone="warning">Quota exceeded. In the last step cluster creation is disabled.</Alert>
              )}
              <NodesFields
                provider={provider}
                mode="wizard"
                showQuota={createsCluster}
                onQuotaExceeded={setQuotaExceeded}
              />
            </div>
          </Section>
        )}
        {step === 'applications' && (
          <Section title="Applications">
            <Applications
              control={form.control}
              projectId={projectId}
              datacenter={datacenter.metadata?.name ?? ''}
              cluster={toCreateCluster(form.getValues()).cluster!}
            />
          </Section>
        )}
      </CloudProvider>
      {step === 'summary' ? (
        <Finish {...props} values={form.getValues()} quotaExceeded={createsCluster && quotaExceeded} />
      ) : (
        <>
          {failedStep === step && (
            <Alert tone="error" title="Some entries are missing or not valid">
              Please check the marked fields.
            </Alert>
          )}
          <StepFooter cancelTo={cancelTo} onBack={onBack}>
            {/* A new element for every step, so that a double click does not skip one. */}
            <Button key={step} id={`km-wizard-${step}-next-btn`} onClick={() => void next()}>
              Next
            </Button>
          </StepFooter>
        </>
      )}
    </FormProvider>
  );
}

interface ApplicationsProps {
  control: Control<WizardValues>;
  projectId: string;
  datacenter: string;
  cluster: Cluster;
}

function Applications({control, ...props}: ApplicationsProps): ReactNode {
  const {field} = useController({control, name: 'applications'});
  const {onChange} = field;
  const change = useCallback((applications: Application[]) => onChange(applications), [onChange]);
  return <ApplicationsField {...props} value={field.value} onChange={change} />;
}

interface FinishProps extends ClusterFormProps {
  values: WizardValues;
  quotaExceeded: boolean;
}

/** The last step: shows everything, and creates the cluster or saves the template. */
function Finish(props: FinishProps): ReactNode {
  const {projectId, provider, datacenter, mode, template, values, quotaExceeded, cancelTo, onBack} = props;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState<'primary' | 'secondary'>();
  const {primary, secondary, savesTemplate} = MODES[mode];
  const {sshKeys} = values;
  const request = toCreateCluster(values);
  const parts = {
    cluster: request.cluster!,
    nodeDeployment: request.nodeDeployment!,
    applications: values.applications,
    sshKeys,
  };

  const addKey = useMutation({
    mutationFn: ({key, cluster}: {key: SshKey; cluster: Cluster}) =>
      assignSshKeyToClusterV2({
        path: {project_id: projectId, cluster_id: cluster.id!, key_id: key.id!},
        throwOnError: true,
      }),
    onSuccess: (_, {key, cluster}) => notify.success(`Added the ${key.name} SSH key to the cluster ${cluster.name}`),
  });
  const create = useMutation({
    mutationFn: async () =>
      (await createClusterV2({path: {project_id: projectId}, body: request, throwOnError: true})).data as Cluster,
    onSuccess: cluster => {
      notify.success(`Created the ${cluster.name} cluster`);
      void queryClient.invalidateQueries({queryKey: ['clusters', projectId]});
      for (const key of sshKeys) {
        addKey.mutate({key, cluster});
      }
      void navigate(`/projects/${projectId}/clusters/${cluster.id}`);
    },
  });

  // Only the main action of the mode "edit" changes the template itself.
  const updates = mode === 'edit-cluster-template' && saving === 'primary';
  const saved = ({id, name}: ClusterTemplate): void => {
    notify.success(`${updates ? 'Updated' : 'Saved'} the ${name} cluster template`);
    const createsCluster = mode === 'create-cluster-template' && saving === 'secondary';
    void navigate(`/projects/${projectId}/clustertemplates`, {
      state: createsCluster ? {createClusterFromTemplateID: id} : undefined,
    });
  };

  return (
    <>
      <Section title="Summary">
        <ClusterSummary {...parts} provider={provider} datacenter={datacenter} />
      </Section>
      {quotaExceeded && <Alert tone="warning">Quota exceeded. The cluster cannot be created.</Alert>}
      <StepFooter cancelTo={cancelTo} onBack={onBack} busy={create.isPending}>
        <Button
          id="km-wizard-create-template-btn"
          variant="outline"
          disabled={create.isPending}
          onClick={() => setSaving('secondary')}
        >
          {secondary}
        </Button>
        {savesTemplate ? (
          <Button id="km-wizard-update-template-btn" onClick={() => setSaving('primary')}>
            {primary}
          </Button>
        ) : (
          <Button
            id="km-wizard-create-btn"
            disabled={create.isPending || quotaExceeded}
            aria-busy={create.isPending}
            onClick={() => create.mutate()}
          >
            {primary}
          </Button>
        )}
      </StepFooter>
      {saving && (
        <SaveClusterTemplateDialog
          {...parts}
          projectId={projectId}
          name={template?.name}
          scope={template?.scope}
          templateId={updates ? template?.id : undefined}
          onSaved={saved}
          onClose={() => setSaving(undefined)}
        />
      )}
    </>
  );
}
