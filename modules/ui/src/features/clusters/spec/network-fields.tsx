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
import {
  Button,
  Checkbox,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  RadioGroup,
  RadioGroupItem,
  Skeleton,
} from '@kubermatic/ui-kit';
import {Pencil} from '@kubermatic/ui-kit/icons';
import {useEffect, useId, useState, type ReactNode} from 'react';
import {useFormContext, useWatch} from 'react-hook-form';
import {useAppConfig} from '@/config/config';
import {CheckField, NumberField, SelectField, TagsField, TextField, toOptions} from '@/components/form-fields';
import {CniLogo} from '@/components/logos';
import {YamlField, fromYaml, toYaml, yamlText} from '@/components/yaml-field';
import {docsUrl} from '@/lib/docs';
import type {Provider} from '@/lib/clusters';
import {useCiliumValues, useCniVersions} from './data';
import type {SpecRules} from './rules';
import {
  DUAL_STACK,
  EXPOSE_STRATEGIES,
  IPV4,
  LOAD_BALANCER,
  canEditCniValues,
  cniVersions,
  nextProxyMode,
  proxyModes,
  type Cni,
  type SpecValues,
} from './values';

interface Form {
  cluster: SpecValues;
}

const CNIS: [Cni, string][] = [
  ['cilium', 'Cilium'],
  ['canal', 'Canal'],
  ['none', 'None'],
];

/** The CNI and the IP family. Keeps the version and the proxy mode in line with them. */
export function CniFields({provider, rules}: {provider?: Provider; rules: SpecRules}): ReactNode {
  const {control, setValue, getValues, formState} = useFormContext<Form>();
  const [cni, version, ipFamily, konnectivity, proxyMode, kubernetes] = useWatch({
    control,
    name: [
      'cluster.cni',
      'cluster.cniVersion',
      'cluster.ipFamily',
      'cluster.konnectivity',
      'cluster.proxyMode',
      'cluster.version',
    ],
  });
  const {data} = useCniVersions(cni);
  const versions = data && cniVersions(data.versions, {cni, ipFamily});
  const preferred = data?.cniDefaultVersion;

  const nextVersion =
    cni === 'none'
      ? ''
      : !versions || versions.includes(version)
        ? version
        : preferred && versions.includes(preferred)
          ? preferred
          : (versions.at(-1) ?? '');
  useEffect(() => {
    if (nextVersion !== version) {
      setValue('cluster.cniVersion', nextVersion, {shouldValidate: !!nextVersion});
    }
  }, [nextVersion, version, setValue]);

  const isChosen = !!formState.dirtyFields.cluster?.proxyMode;
  const nextMode = nextProxyMode({cni, konnectivity, proxyMode, version: kubernetes}, isChosen);
  useEffect(() => {
    if (nextMode !== proxyMode) {
      setValue('cluster.proxyMode', nextMode);
    }
  }, [nextMode, proxyMode, setValue]);

  return (
    <>
      <Field label="CNI Plugin">
        <RadioGroup
          aria-label="CNI Plugin"
          orientation="horizontal"
          value={cni}
          onValueChange={next => {
            setValue('cluster.cni', next as Cni, {shouldDirty: true});
            setValue('cluster.cniVersion', '');
          }}
        >
          {CNIS.filter(([value]) => value !== 'cilium' || provider !== 'edge').map(([value, label]) => (
            <RadioGroupItem key={value} value={value}>
              {value === 'none' ? label : <CniLogo cni={value} />}
            </RadioGroupItem>
          ))}
        </RadioGroup>
      </Field>
      {cni !== 'none' && (
        <SelectField
          control={control}
          name="cluster.cniVersion"
          label="CNI Plugin Version"
          required
          options={toOptions(versions ?? (version ? [version] : []))}
        />
      )}
      {rules.dualStack && (
        <Field
          label="IP Family"
          description="Dual Stack is a technology preview feature, some limitations may apply depending on the chosen provider. Please see the KKP documentation for more details."
        >
          <RadioGroup
            aria-label="IP Family"
            orientation="horizontal"
            value={ipFamily}
            onValueChange={next => {
              setValue('cluster.ipFamily', String(next), {shouldDirty: true});
              // Older versions of Canal do not support dual stack.
              if (getValues('cluster.cni') === 'canal') {
                setValue('cluster.cniVersion', '');
              }
            }}
          >
            <RadioGroupItem value={IPV4}>IPv4</RadioGroupItem>
            <RadioGroupItem value={DUAL_STACK}>IPv4 and IPv6 (Dual Stack)</RadioGroupItem>
          </RadioGroup>
        </Field>
      )}
    </>
  );
}

/** A link to the documentation, as part of a description. */
function DocsLink({path}: {path: string}): ReactNode {
  const {config, version} = useAppConfig();
  if (config.branding?.hide_documentation_links) {
    return null;
  }
  return (
    <>
      {' '}
      Check the{' '}
      <a className="underline" href={docsUrl(path, version)} target="_blank" rel="noopener noreferrer">
        documentation
      </a>{' '}
      for more information.
    </>
  );
}

const NETWORKING = 'tutorials-howtos/networking';

export function ProxyModeField(): ReactNode {
  const {control} = useFormContext<Form>();
  const [cni, konnectivity] = useWatch({control, name: ['cluster.cni', 'cluster.konnectivity']});
  return (
    <SelectField
      control={control}
      name="cluster.proxyMode"
      label="Proxy Mode"
      options={toOptions(proxyModes({cni, konnectivity}))}
      description={
        <>
          kube-proxy mode for in-cluster service routing.
          <DocsLink path={`${NETWORKING}/cni-cluster-network/#proxy-mode`} />
        </>
      }
    />
  );
}

export function ExposeStrategyField(): ReactNode {
  const {control} = useFormContext<Form>();
  return (
    <SelectField
      control={control}
      name="cluster.exposeStrategy"
      label="Expose Strategy"
      options={toOptions(EXPOSE_STRATEGIES)}
      description={
        <>
          Leave empty to use the default value.
          <DocsLink path={`${NETWORKING}/expose-strategies/#configure-the-expose-strategy`} />
        </>
      }
    />
  );
}

/** Who may connect to the API server and to node ports, as far as the cluster supports it. */
export function AllowedRangesFields({rules}: {rules: SpecRules}): ReactNode {
  const {control} = useFormContext<Form>();
  const exposeStrategy = useWatch({control, name: 'cluster.exposeStrategy'});
  return (
    <>
      {exposeStrategy === LOAD_BALANCER && (
        <TagsField
          control={control}
          name="cluster.apiServerRanges"
          label="Allowed IP Ranges for API server"
          placeholder="IP CIDRs..."
          description={
            <>
              Use commas, space or enter key as the separators. This feature is dependent on cloud provider
              capabilities.
              <DocsLink path={`${NETWORKING}/apiserver-policies/#api-server-allowed-source-ip-ranges`} />
            </>
          }
        />
      )}
      {rules.nodePortRanges && (
        <TagsField
          control={control}
          name="cluster.nodePortRanges"
          label="Allowed IP Ranges for NodePorts"
          placeholder="IP CIDRs..."
        />
      )}
    </>
  );
}

/** Networks of pods and services. They cannot be changed later. */
export function CidrFields(): ReactNode {
  const {control} = useFormContext<Form>();
  const isDualStack = useWatch({control, name: 'cluster.ipFamily'}) === DUAL_STACK;
  const prefix = (family: string): string => (isDualStack ? `${family} ` : '');
  return (
    <div className={isDualStack ? 'grid gap-6 sm:grid-cols-2' : undefined}>
      <div className="flex min-w-0 flex-col gap-4">
        <TextField control={control} name="cluster.podsV4" label={`${prefix('IPv4')}Pods CIDR`} />
        <TextField control={control} name="cluster.servicesV4" label={`${prefix('IPv4')}Services CIDR`} />
        <NumberField
          control={control}
          name="cluster.maskV4"
          label={`${prefix('IPv4')}Node CIDR Mask Size`}
          min={1}
          max={32}
          integer
        />
      </div>
      {isDualStack && (
        <div className="flex min-w-0 flex-col gap-4">
          <TextField control={control} name="cluster.podsV6" label="IPv6 Pods CIDR" />
          <TextField control={control} name="cluster.servicesV6" label="IPv6 Services CIDR" />
          <NumberField
            control={control}
            name="cluster.maskV6"
            label="IPv6 Node CIDR Mask Size"
            min={1}
            max={128}
            integer
          />
        </div>
      )}
    </div>
  );
}

export function DnsCacheField(): ReactNode {
  const {control} = useFormContext<Form>();
  return <CheckField control={control} name="cluster.dnsCache" label="Node Local DNS Cache" />;
}

/** `locked` for new clusters, and for clusters that use Konnectivity already. */
export function KonnectivityField({locked}: {locked: boolean}): ReactNode {
  const {control} = useFormContext<Form>();
  return (
    <CheckField
      control={control}
      name="cluster.konnectivity"
      label="Konnectivity"
      disabled={locked}
      description="OpenVPN support is deprecated, hence Konnectivity can no longer be disabled."
    />
  );
}

interface CiliumValues extends Record<string, unknown> {
  ingressController?: {enabled?: boolean};
}
const INGRESS = {enabled: true, loadbalancerMode: 'shared', default: true, enforceHttps: false};

/** Values for the installation of Cilium. Only new clusters have them. */
export function CiliumValuesFields(): ReactNode {
  const {control, setValue} = useFormContext<Form>();
  const [cni, cniVersion, values] = useWatch({
    control,
    name: ['cluster.cni', 'cluster.cniVersion', 'cluster.cniValues'],
  });
  const canEdit = canEditCniValues({cni, cniVersion});
  const defaults = useCiliumValues(canEdit);
  const [editing, setEditing] = useState(false);
  if (!canEdit) {
    return null;
  }
  if (!values && defaults.isPending) {
    return <Skeleton className="h-10 w-full" />;
  }

  const current = values || (defaults.data ?? '');
  const parsed = fromYaml<CiliumValues>(current) ?? {};
  const setIngress = (enabled: boolean): void => {
    const next = {...parsed, ingressController: INGRESS} as CiliumValues;
    if (!enabled) {
      delete next.ingressController;
    }
    setValue('cluster.cniValues', toYaml(next), {shouldDirty: true});
  };

  return (
    <>
      <IngressField checked={!!parsed.ingressController?.enabled} onChange={setIngress} />
      <Button type="button" variant="outline" className="self-start" onClick={() => setEditing(true)}>
        <Pencil />
        Edit CNI Values
      </Button>
      {editing && (
        <CniValuesDialog
          values={current}
          onSave={text => {
            setValue('cluster.cniValues', toYaml(fromYaml(text) ?? {}), {shouldDirty: true});
            setEditing(false);
          }}
          onClose={() => setEditing(false)}
        />
      )}
    </>
  );
}

function IngressField({checked, onChange}: {checked: boolean; onChange: (checked: boolean) => void}): ReactNode {
  const descriptionId = useId();
  return (
    <div className="flex flex-col gap-1">
      <label className="flex w-fit items-center gap-2 text-sm">
        <Checkbox checked={checked} aria-describedby={descriptionId} onCheckedChange={next => onChange(next)} />
        Ingress
      </label>
      <p id={descriptionId} className="text-xs text-muted-foreground">
        Enable Cilium kubernetes ingress support
      </p>
    </div>
  );
}

interface CniValuesDialogProps {
  values: string;
  onSave: (values: string) => void;
  onClose: () => void;
}

function CniValuesDialog({values, onSave, onClose}: CniValuesDialogProps): ReactNode {
  const [text, setText] = useState(values);
  const error = yamlText.safeParse(text).error?.issues[0]?.message;
  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Initial CNI Values</DialogTitle>
        </DialogHeader>
        <DialogBody>
          <YamlField
            label="Values"
            description="Use custom values to override the default configuration of the CNI."
            value={text}
            onChange={setText}
            error={error}
          />
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" disabled={!!error} onClick={() => onSave(text)}>
            Save CNI Values
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The proxy that machines use for their own connections. */
export function EgressProxyFields(): ReactNode {
  const {control} = useFormContext<Form>();
  return (
    <fieldset className="flex min-w-0 flex-col gap-4">
      <legend className="mb-2 text-sm font-medium">Node Egress Proxy</legend>
      <p className="text-xs text-muted-foreground">
        Sets the HTTP_PROXY, HTTPS_PROXY and NO_PROXY environment variables on worker nodes. Used for node egress such
        as container image pulls and package downloads; does not affect control-plane traffic to the cloud provider.
        Leave empty to inherit the datacenter/seed proxy.
      </p>
      <TextField
        control={control}
        name="cluster.httpProxy"
        label="HTTP(S) Proxy"
        placeholder="http://proxy.corp.example.com:3128"
        description="Used for both HTTP and HTTPS egress from cluster nodes."
      />
      <TagsField
        control={control}
        name="cluster.noProxy"
        label="No Proxy"
        placeholder="Hosts, domains, IPs or CIDRs..."
        description="List of destinations that bypass the proxy, e.g. .cluster.local, 10.0.0.0/8, localhost. Use commas, space or enter key as the separators."
      />
    </fieldset>
  );
}
