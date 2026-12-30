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

import type {Provider} from '@/lib/clusters';
import {alibaba} from './alibaba';
import {anexia} from './anexia';
import {aws} from './aws';
import {azure} from './azure';
import {baremetal} from './baremetal';
import {bringyourown} from './bringyourown';
import {digitalocean} from './digitalocean';
import {edge} from './edge';
import {gcp} from './gcp';
import {hetzner} from './hetzner';
import {kubevirt} from './kubevirt';
import {nutanix} from './nutanix';
import {openstack} from './openstack';
import type {ProviderForm} from './types';
import {vmwareclouddirector} from './vmwareclouddirector';
import {vsphere} from './vsphere';

export const PROVIDER_FORMS: Partial<Record<Provider, ProviderForm>> = {
  alibaba,
  anexia,
  aws,
  azure,
  baremetal,
  bringyourown,
  digitalocean,
  edge,
  gcp,
  hetzner,
  kubevirt,
  nutanix,
  openstack,
  vmwareclouddirector,
  vsphere,
};
