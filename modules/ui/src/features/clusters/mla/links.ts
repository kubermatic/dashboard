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

import type {Cluster} from '@/api/generated';
import {useAppConfig} from '@/config/config';
import {useDatacenter, useSeedSettings} from '@/data/datacenters';
import {useProject} from '@/data/projects';
import {useAdminSettings} from '@/data/settings';

const ORGANIZATION = 'mla.k8c.io/organization';

/** Addresses of the monitoring tools of the seed. Undefined if they are switched off or not known yet. */
export function useMlaLinks(projectId: string, cluster: Cluster): {alertmanager?: string; grafana?: string} {
  const {mlaAlertmanagerPrefix, mlaGrafanaPrefix} = useAdminSettings();
  const {config} = useAppConfig();
  const seed = useDatacenter(cluster.spec?.cloud?.dc)?.spec?.seed;
  const settings = useSeedSettings(seed).data;
  const organization = useProject(projectId).data?.annotations?.[ORGANIZATION];
  if (!seed || !settings) {
    return {};
  }
  const host = `${settings.seedDNSOverwrite || seed}.${config.mla_links_domain || window.location.hostname}`;
  return {
    alertmanager: mlaAlertmanagerPrefix ? `https://${mlaAlertmanagerPrefix}.${host}/${cluster.id}` : undefined,
    grafana: mlaGrafanaPrefix
      ? `https://${mlaGrafanaPrefix}.${host}/${organization ? `?orgId=${organization}` : ''}`
      : undefined,
  };
}

const EXPORTERS = [
  {name: 'node-exporter', metrics: 'node-related metrics'},
  {name: 'kube-state-metrics', metrics: 'Kubernetes workload metrics'},
];

/** Tells which exporters are missing for the dashboards. */
export function missingExporters(deployed: (string | undefined)[]): string | undefined {
  const missing = EXPORTERS.filter(({name}) => !deployed.includes(name));
  if (missing.length === 0) {
    return undefined;
  }
  const metrics = missing.map(item => item.metrics).join(' and ');
  const names = missing.map(item => item.name).join(' and ');
  const verb = missing.length > 1 ? 'applications are' : 'application is';
  return `To see ${metrics} in Grafana dashboards, make sure the ${names} ${verb} deployed in this cluster.`;
}
