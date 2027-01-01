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

import {useSearchParams} from 'react-router';

/**
 * The open tab, for `Tabs`. It is part of the address, so the back button of the browser returns to the previous tab, and
 * a reload keeps it. The first tab is the default.
 */
export function useTab(tabs: string[]): {value: string; onValueChange: (tab: string) => void} {
  const [params, setParams] = useSearchParams();
  const [first = ''] = tabs;
  const tab = params.get('tab') ?? first;
  return {
    value: tabs.includes(tab) ? tab : first,
    onValueChange: next =>
      setParams(current => {
        const changed = new URLSearchParams(current);
        if (next === first) {
          changed.delete('tab');
        } else {
          changed.set('tab', next);
        }
        return changed;
      }),
  };
}
