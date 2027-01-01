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

import hooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {ignores: ['dist', 'node_modules', 'src/api/generated']},
  ...tseslint.configs.recommended,
  hooks.configs.flat.recommended,
  {
    // Enterprise code may only be reached through the edition alias, so that CE builds never contain it.
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/ee/**'],
    rules: {'no-restricted-imports': ['error', {patterns: ['@/ee/*', '**/ee/*']}]},
  },
);
