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
  Alert,
  Button,
  CodeBlock,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  RadioGroup,
  RadioGroupItem,
} from '@kubermatic/ui-kit';
import {useState, type ReactNode} from 'react';
import type {Cluster} from '@/api/generated';
import {useAppConfig} from '@/config/config';
import {useMe} from '@/data/me';
import {docsUrl} from '@/lib/docs';

const OIDC_DOCS = 'tutorials-howtos/oidc-provider-configuration/share-clusters-via-delegated-oidc-authentication/';

/** Browsers open these addresses themselves, so that the login of the identity provider can appear. */
export const openInNewTab = (url: string): Window | null => window.open(url, '_blank', 'noopener,noreferrer');

export const kubeconfigUrl = (projectId: string, clusterId: string): string =>
  `/api/v2/projects/${projectId}/clusters/${clusterId}/kubeconfig`;

export function dashboardUrl(projectId: string, clusterId: string): string {
  const query = new URLSearchParams({projectID: projectId, clusterID: clusterId, origin: window.location.origin});
  return `/api/v2/dashboard/login?${query}`;
}

function oidcKubeconfigUrl(projectId: string, clusterId: string, userId: string, plugin: boolean): string {
  const {origin} = window.location;
  const query = new URLSearchParams({
    project_id: projectId,
    cluster_id: clusterId,
    user_id: userId,
    oidc_kubelogin_enabled: String(plugin),
    origin,
  });
  return `${origin}/api/v1/kubeconfig?${query}`;
}

const METHODS = [
  {value: 'api', label: 'OIDC via KKP API', description: 'Stores the token directly in the kubeconfig file.'},
  {
    value: 'plugin',
    label: 'OIDC via oidc-login plugin',
    description: 'Uses the kubectl oidc-login plugin to fetch tokens dynamically.',
  },
];

interface KubeconfigDialogProps {
  projectId: string;
  cluster: Cluster;
  /** Shows a link for other users instead of the download. */
  share?: boolean;
  onClose: () => void;
}

export function KubeconfigDialog({projectId, cluster, share, onClose}: KubeconfigDialogProps): ReactNode {
  const {config, version} = useAppConfig();
  const me = useMe();
  const [method, setMethod] = useState('api');
  const url = oidcKubeconfigUrl(projectId, cluster.id!, me?.id ?? '', method === 'plugin');

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{share ? 'Share Kubeconfig' : 'Download Kubeconfig'}</DialogTitle>
          {share && (
            <DialogDescription>
              Share <b>{cluster.name}</b> cluster with other users by giving them the following link that can be used to
              authenticate with an OIDC provider and then generate a kubeconfig file.
              {!config.branding?.hide_documentation_links && (
                <>
                  {' '}
                  <a href={docsUrl(OIDC_DOCS, version)} target="_blank" rel="noopener noreferrer" className="underline">
                    Visit our documentation
                  </a>{' '}
                  for more details.
                </>
              )}
            </DialogDescription>
          )}
        </DialogHeader>
        <DialogBody className="flex flex-col gap-4">
          <Field label="Authentication Method">
            <RadioGroup
              aria-label="Authentication Method"
              value={method}
              onValueChange={value => setMethod(String(value))}
            >
              {METHODS.map(({value, label, description}) => (
                <RadioGroupItem key={value} value={value}>
                  <span className="flex flex-col">
                    <span className="font-medium">{label}</span>
                    <span className="text-sm text-muted-foreground">{description}</span>
                  </span>
                </RadioGroupItem>
              ))}
            </RadioGroup>
          </Field>
          {method === 'plugin' && <PluginInstructions />}
          {share && <CodeBlock copyLabel="Copy link">{url}</CodeBlock>}
        </DialogBody>
        <DialogFooter>
          {share ? (
            <Button onClick={onClose}>Got It</Button>
          ) : (
            <Button
              disabled={!me}
              onClick={() => {
                openInNewTab(url);
                onClose();
              }}
            >
              Get Kubeconfig
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PluginInstructions(): ReactNode {
  return (
    <Alert title="To use this option, install the kubelogin plugin:">
      <div className="flex flex-col gap-3">
        <div>
          On Linux / macOS
          <CodeBlock>brew install kubelogin</CodeBlock>
        </div>
        <div>
          On Windows (Chocolatey)
          <CodeBlock>choco install kubelogin</CodeBlock>
        </div>
        <div>
          With Krew, the kubectl plugin manager, which needs{' '}
          <a
            href="https://krew.sigs.k8s.io/docs/user-guide/setup/install/"
            target="_blank"
            rel="noopener noreferrer"
            className="underline"
          >
            to be installed first
          </a>
          <CodeBlock>kubectl krew install oidc-login</CodeBlock>
        </div>
      </div>
    </Alert>
  );
}
