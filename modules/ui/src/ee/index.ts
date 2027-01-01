//                Kubermatic Enterprise Read-Only License
//                       Version 1.0 ("KERO-1.0”)
//                   Copyright © 2026 Kubermatic GmbH
//
// 1. You may only view, read and display for studying purposes the source
//    code of the software licensed under this license, and, to the extent
//    explicitly provided under this license, the binary code.
// 2. Any use of the software which exceeds the foregoing right, including,
//    without limitation, its execution, compilation, copying, modification
//    and distribution, is expressly prohibited.
// 3. THE SOFTWARE IS PROVIDED “AS IS”, WITHOUT WARRANTY OF ANY KIND,
//    EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
//    MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
//    IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY
//    CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT,
//    TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE
//    SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
//
// END OF TERMS AND CONDITIONS

import {lazy} from 'react';
import type {Edition} from '@/lib/edition';
import {GroupNames} from './groups/names';
import {ProjectQuota} from './quotas/project-quota';
import {QuotaEstimate} from './quotas/quota-estimate';
import {ThemeField} from './theming/theme-field';

export const edition: Edition = {
  isEnterprise: true,
  projectPages: {
    groups: async () => ({Component: (await import('./groups/page')).GroupsPage}),
    clusterbackups: async () => ({Component: (await import('./cluster-backups/backups')).ClusterBackupsPage}),
    clusterschedules: async () => ({Component: (await import('./cluster-backups/schedules')).ClusterSchedulesPage}),
    clusterrestores: async () => ({Component: (await import('./cluster-backups/restores')).ClusterRestoresPage}),
    backupstoragelocations: async () => ({
      Component: (await import('./cluster-backups/storage-locations')).StorageLocationsPage,
    }),
    kyvernopolicies: async () => ({Component: (await import('./kyverno/project-policies')).ProjectKyvernoPoliciesPage}),
  },
  adminPages: {
    kyvernopolicies: async () => ({Component: (await import('./kyverno/admin-policies')).AdminKyvernoPoliciesPage}),
    metering: async () => ({Component: (await import('./metering/page')).MeteringPage}),
    'metering/schedule/:scheduleId': async () => ({Component: (await import('./metering/reports')).SchedulePage}),
    quotas: async () => ({Component: (await import('./quotas/admin')).QuotasPage}),
  },
  ThemeField,
  ProjectQuota,
  QuotaEstimate,
  GroupNames,
  AllowedRegistries: lazy(async () => ({
    default: (await import('./allowed-registries/allowed-registries')).AllowedRegistries,
  })),
  ClusterKyvernoPolicies: lazy(async () => ({
    default: (await import('./kyverno/cluster-policies')).ClusterKyvernoPolicies,
  })),
  ClusterStorageLocation: lazy(async () => ({
    default: (await import('./cluster-backups/cluster-storage-location')).ClusterStorageLocation,
  })),
};
