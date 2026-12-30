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

import {cn} from '@kubermatic/ui-kit';
import type {ReactNode} from 'react';
import {providerName} from '@/lib/clusters';

// The logos are made for a light background. In dark mode they are white.
const WHITE = 'dark:opacity-85 dark:brightness-0 dark:invert';
const SPECIAL_FILES: Record<string, string> = {
  bringYourOwn: 'customkubernetescluster.svg',
  kubeOne: 'kubeone.svg',
  vsphere: 'vsphere.png',
};

interface PictureProps {
  src: string;
  /** Another picture for dark mode. */
  dark?: string;
  alt: string;
  className: string;
}

function Picture({src, dark, alt, className}: PictureProps): ReactNode {
  if (!dark) {
    return <img src={src} alt={alt} title={alt || undefined} className={cn(className, WHITE)} />;
  }
  return (
    <>
      <img src={src} alt={alt} title={alt || undefined} className={cn(className, 'dark:hidden')} />
      <img src={dark} alt={alt} title={alt || undefined} className={cn(className, 'hidden dark:block')} />
    </>
  );
}

/** The logo of a provider. It contains the name, so no text is needed next to it. */
export function ProviderLogo({provider, className}: {provider?: string; className?: string}): ReactNode {
  const name = providerName(provider);
  if (!provider || name === provider) {
    return name;
  }
  const url = (file: string): string => `/assets/images/clouds/${file}`;
  return (
    <Picture
      src={url(SPECIAL_FILES[provider] ?? `${provider}.svg`)}
      dark={provider === 'kubevirt' ? url('kubevirt-dark.svg') : undefined}
      alt={name}
      className={cn('h-5 w-22 shrink-0 object-contain object-left', className)}
    />
  );
}

const SYSTEM_FILES: Record<string, string> = {
  amzn2: 'amazon-linux-2',
  flatcar: 'flatcar',
  rhel: 'rhel',
  rockylinux: 'rocky-linux',
  ubuntu: 'ubuntu',
};

/** An operating system with its logo. */
export function SystemName({system, children}: {system: string; children: ReactNode}): ReactNode {
  const file = SYSTEM_FILES[system];
  return (
    <span className="inline-flex items-center gap-2">
      {file && <Picture src={`/assets/images/os/${file}.svg`} alt="" className="h-4 w-5 shrink-0 object-contain" />}
      {children}
    </span>
  );
}

const CNI_NAMES: Record<string, string> = {canal: 'Canal', cilium: 'Cilium'};

/** The logo of a network plugin. It contains the name. */
export function CniLogo({cni = ''}: {cni?: string}): ReactNode {
  const name = CNI_NAMES[cni];
  if (!name) {
    return cni;
  }
  return (
    <Picture
      src={`/assets/images/cni/${cni}.svg`}
      dark={cni === 'cilium' ? '/assets/images/cni/cilium-dark.svg' : undefined}
      alt={name}
      className={cn('shrink-0 object-contain object-left', cni === 'cilium' ? 'h-8 w-20' : 'h-6 w-11')}
    />
  );
}

const FLAGS = import.meta.glob<string>('/node_modules/flag-icons/flags/4x3/*.svg', {
  eager: true,
  import: 'default',
  query: '?url&no-inline',
});

/** The flag for an ISO 3166 code, or nothing when there is none. */
export function Flag({country = ''}: {country?: string}): ReactNode {
  const src = FLAGS[`/node_modules/flag-icons/flags/4x3/${country.toLowerCase()}.svg`];
  return src && <img src={src} alt="" loading="lazy" className="h-3.5 w-auto shrink-0 rounded-xs ring-1 ring-border" />;
}
