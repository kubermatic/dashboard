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

import type {VersionInfo} from '@/config/config';

const DOCS = 'https://docs.kubermatic.com/kubermatic';

/** The documentation of the installed minor version, or of the latest one for builds without a version. */
export function docsUrl(path: string, {semver}: VersionInfo = {}): string {
  const version = semver?.major === undefined ? 'main' : `v${semver.major}.${semver.minor}`;
  return `${DOCS}/${version}/${path}`;
}

export function releaseNotesUrl(version: VersionInfo): string {
  return docsUrl(`release-notes/#${(version.semver?.raw ?? '').replaceAll('.', '')}`, version);
}
