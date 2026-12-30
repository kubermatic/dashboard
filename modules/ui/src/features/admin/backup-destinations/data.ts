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

import type {BackupDestination, SeedSpec} from '@/api/generated';

export const ADMIN_SEEDS = ['admin-seeds'];

/** The generated type is flat, but the API nests everything except the name in `spec`. */
export interface Seed {
  name: string;
  spec?: SeedSpec;
}

export interface Destination extends BackupDestination {
  name: string;
  isDefault: boolean;
}

export function backupSettings({spec}: Seed): {destinations: Destination[]; defaultDestination?: string} {
  const {destinations = {}, defaultDestination} = spec?.etcdBackupRestore ?? {};
  return {
    defaultDestination,
    destinations: Object.entries(destinations).map(([name, destination]) => ({
      ...destination,
      name,
      isDefault: name === defaultDestination,
    })),
  };
}
