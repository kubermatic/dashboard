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
import {Alert, Page, PageContent, PageHeader, Skeleton, Stepper} from '@kubermatic/ui-kit';
import {useEffect, useRef, useState, type ReactNode} from 'react';
import {Link, useLocation, useSearchParams} from 'react-router';
import type {ClusterTemplate} from '@/api/generated';
import {useDatacenter, useDatacenters} from '@/data/datacenters';
import {useProjectId} from '@/data/projects';
import {getProvider, type Provider} from '@/lib/clusters';
import {randomName} from '@/lib/random-name';
import {useWizardStep} from '@/lib/wizard-step';
import {ClusterForm} from './cluster-form';
import {useClusterTemplate} from './data';
import {ProviderStep, type Place} from './provider-step';
import {MODES, type WizardMode} from './request';

/** Creates a cluster or a cluster template. Other pages pass the mode, and the ID of a template to start with. */
export function WizardPage(): ReactNode {
  const projectId = useProjectId();
  const [params] = useSearchParams();
  const templateId = params.get('clusterTemplateID') ?? undefined;
  const {mode = 'create-user-cluster'} = (useLocation().state ?? {}) as {mode?: WizardMode};
  const template = useClusterTemplate(projectId, templateId);

  const back = mode === 'create-user-cluster' ? 'clusters' : 'clustertemplates';
  const cancelTo = `/projects/${projectId}/${back}`;
  return (
    <Page>
      <PageHeader
        title={MODES[mode].title}
        back={{label: back === 'clusters' ? 'Clusters' : 'Cluster Templates', render: <Link to={cancelTo} />}}
      />
      <PageContent>
        {templateId && !template.data ? (
          <Skeleton role="status" aria-label="Loading" className="h-96 w-full" />
        ) : (
          <Wizard
            key={`${mode}/${templateId}`}
            projectId={projectId}
            mode={mode}
            template={template.data}
            cancelTo={cancelTo}
          />
        )}
      </PageContent>
    </Page>
  );
}

const STEPS = [
  {value: 'provider', label: 'Provider'},
  {value: 'cluster', label: 'Cluster'},
  {value: 'settings', label: 'Settings'},
  {value: 'initial-nodes', label: 'Initial Nodes'},
  {value: 'applications', label: 'Applications'},
  {value: 'summary', label: 'Summary'},
];

/** The datacenter of a template is fixed. KKP does not manage the machines of all providers. */
function stepsFor(provider: Provider | undefined, hasTemplate: boolean): typeof STEPS {
  const hidden = [
    ...(hasTemplate ? ['provider'] : []),
    ...(provider === 'bringyourown' ? ['settings', 'initial-nodes'] : []),
    ...(provider === 'edge' ? ['settings'] : []),
  ];
  return STEPS.filter(({value}) => !hidden.includes(value));
}

interface WizardProps {
  projectId: string;
  mode: WizardMode;
  template?: ClusterTemplate;
  cancelTo: string;
}

function Wizard({projectId, mode, template, cancelTo}: WizardProps): ReactNode {
  const [place, setPlace] = useState(() => placeOf(template));
  const [prefix] = useState(randomName);
  const datacenters = useDatacenters();
  const datacenter = useDatacenter(place?.datacenter);
  const steps = stepsFor(place?.provider, !!template);
  const [index, setIndex] = useWizardStep();
  const step = steps[index]!.value;
  const go = (offset: number): void => setIndex(index + offset);

  const content = useRef<HTMLDivElement>(null);
  const shownStep = useRef(step);
  useEffect(() => {
    // Starts at the top of the new step, also for screen readers.
    if (shownStep.current !== step) {
      shownStep.current = step;
      content.current?.focus();
    }
  }, [step]);

  return (
    <div className="flex flex-col gap-6">
      <Stepper
        steps={steps}
        value={step}
        onValueChange={next => setIndex(steps.findIndex(({value}) => value === next))}
        className="overflow-x-auto pb-1"
      />
      <div
        ref={content}
        tabIndex={-1}
        role="group"
        aria-label={steps[index]!.label}
        className="flex min-w-0 flex-col gap-6 outline-none"
      >
        {step === 'provider' && (
          <ProviderStep
            place={place}
            cancelTo={cancelTo}
            onChange={next => {
              setPlace(next);
              if (next.datacenter) {
                go(1);
              }
            }}
            onNext={() => go(1)}
          />
        )}
        {place && datacenter && (
          <ClusterForm
            // The entries belong to the datacenter.
            key={`${place.provider}/${place.datacenter}`}
            projectId={projectId}
            provider={place.provider}
            datacenter={datacenter}
            mode={mode}
            template={template}
            prefix={prefix}
            step={step}
            cancelTo={cancelTo}
            onBack={index > 0 ? () => go(-1) : undefined}
            onNext={() => go(1)}
          />
        )}
        {template && datacenters.data && !datacenter && (
          <Alert tone="error">
            The datacenter {place?.datacenter} of the cluster template {template.name} is not available.
          </Alert>
        )}
      </div>
    </div>
  );
}

function placeOf(template?: ClusterTemplate): Place | undefined {
  const provider = template?.cluster && getProvider(template.cluster);
  return provider && {provider, datacenter: template?.cluster?.spec?.cloud?.dc ?? ''};
}
