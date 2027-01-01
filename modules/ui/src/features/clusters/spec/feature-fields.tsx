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
import {edition} from '@edition';
import {Skeleton} from '@kubermatic/ui-kit';
import {Suspense, type ReactNode} from 'react';
import {useController, useFormContext, useWatch, type FieldPath} from 'react-hook-form';
import {CheckField} from '@/components/form-fields';
import type {SpecRules} from './rules';
import {Nested} from './security-fields';
import type {SpecValues} from './values';

interface Form {
  cluster: SpecValues;
}

const ENFORCED = 'Enforced by your admin and cannot be changed.';

interface OptionProps {
  name: FieldPath<Form>;
  id?: string;
  label: string;
  /** The option is locked. Says why, before the description. */
  locked?: string | false;
  description?: string;
}

function Option({locked, description, ...props}: OptionProps): ReactNode {
  const {control} = useFormContext<Form>();
  return (
    <CheckField
      control={control}
      disabled={!!locked}
      description={[locked, description].filter(Boolean).join(' ')}
      {...props}
    />
  );
}

/** Needs the Enterprise Edition. */
export function BackupFields({projectId}: {projectId: string}): ReactNode {
  const {control} = useFormContext<Form>();
  const enabled = useWatch({control, name: 'cluster.backup'});
  const {field, fieldState} = useController({control, name: 'cluster.backupLocation'});
  const {ClusterStorageLocation} = edition;
  return (
    <>
      <Option
        name="cluster.backup"
        label="Cluster Backup"
        description="Installs Velero in this cluster so cluster resources and volume data can be backed up to the selected backup storage location."
      />
      {enabled && ClusterStorageLocation && (
        <Nested>
          <Suspense fallback={<Skeleton className="h-10 w-full" />}>
            <ClusterStorageLocation
              projectId={projectId}
              value={field.value}
              onChange={field.onChange}
              error={fieldState.error?.message}
            />
          </Suspense>
        </Nested>
      )}
    </>
  );
}

export const CsiField = ({rules}: {rules: SpecRules}): ReactNode => (
  <Option
    name="cluster.disableCsi"
    label="Disable CSI Driver"
    locked={
      rules.csiDisabled && 'The CSI driver is disabled by your admin in the chosen datacenter and cannot be enabled.'
    }
    description="Skips installation of the provider's default CSI driver, leaving the cluster without dynamic volume provisioning or snapshots. It cannot be turned on while existing volumes still use the driver."
  />
);

export function KubeLbFields({rules}: {rules: SpecRules}): ReactNode {
  const {control} = useFormContext<Form>();
  const enabled = useWatch({control, name: 'cluster.kubelb'});
  return (
    <>
      <Option
        name="cluster.kubelb"
        label="Kubermatic KubeLB"
        locked={
          rules.kubelb.enforced &&
          'Kubermatic KubeLB is enforced by your admin in the chosen datacenter and cannot be disabled.'
        }
        description="Enable to use Kubermatic KubeLB for managing load balancers in your cluster. This allows automatic provisioning and management of load balancers for your services."
      />
      {enabled && (
        <Nested>
          <Option
            name="cluster.kubelbClass"
            label="Use LoadBalancer Class"
            description="Enable to limit KubeLB to only process services with Kubernetes LoadBalancer Class named `kubelb`. When disabled, KubeLB will manage all services of type `LoadBalancer`"
          />
          <Option
            name="cluster.kubelbGatewayApi"
            label="Enable Gateway API"
            description="Enable to use Gateway APIs. KKP will install the Gateway API CRDs in this cluster."
          />
        </Nested>
      )}
    </>
  );
}

export const DashboardField = (): ReactNode => (
  <Option
    name="cluster.dashboard"
    label="Kubernetes Dashboard"
    description="Kubernetes Dashboard is no longer maintained. This feature is deprecated and may be removed in a future release."
  />
);

export const OpaField = ({rules: {opa}}: {rules: SpecRules}): ReactNode => (
  <Option
    name="cluster.opa"
    id="km-wizard-opa-integration-checkbox"
    label="OPA Integration"
    locked={opa.enforced && `OPA Integration is ${opa.enabled ? 'enforced' : 'disabled'} by your admin.`}
    description="OPA (Open Policy Agent) has been deprecated in KKP 2.28 and will be removed in a future release. Kyverno has replaced it as an Enterprise Edition feature for policy management."
  />
);

export const KyvernoField = (): ReactNode => (
  <Option
    name="cluster.kyverno"
    label="Kyverno Policy Management"
    description="Deploys Kyverno for policy management. Its controllers run in the cluster control plane and register admission webhooks that validate and mutate resources in this user cluster."
  />
);

/** Logging and monitoring. Needs the MLA stack on the seed cluster. */
export const MlaFields = ({rules}: {rules: SpecRules}): ReactNode => (
  <>
    <Option
      name="cluster.logging"
      label="User Cluster Logging"
      locked={rules.logging.enforced && ENFORCED}
      description="Collects logs from all pods in this user cluster and ships them to the central Grafana Loki store."
    />
    <Option
      name="cluster.monitoring"
      label="User Cluster Monitoring"
      locked={rules.monitoring.enforced && ENFORCED}
      description="Scrapes metrics from this user cluster and writes them to the central metrics store for viewing in Grafana."
    />
  </>
);

/** Only for new clusters. */
export const SshKeyAgentField = (): ReactNode => (
  <Option
    name="cluster.sshKeyAgent"
    label="User SSH Key Agent"
    description="Enable to deploy User SSH Key Agent to the cluster. It cannot be changed once the cluster is created."
  />
);

/** Only for OpenStack. */
export const SkipRouterField = (): ReactNode => <Option name="cluster.skipRouter" label="Skip Router Reconciliation" />;
