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

import {useEffect, useRef, useState} from 'react';
import {useLocation, useNavigate, type Location} from 'react-router';

interface StepState {
  step?: number;
  /** The wizard that has added the entry to the history. */
  wizard?: string;
}

/** The step that an entry of the history belongs to. */
export const stepOf = ({state}: Location): number => (state as StepState | null)?.step ?? 0;

/**
 * The step of a wizard, as an index. Every step is an entry in the history of the browser, so its back button goes to
 * the previous step. The one to go forward does nothing, see `useBackButton`.
 */
export function useWizardStep(): [step: number, setStep: (step: number) => void] {
  const location = useLocation();
  const navigate = useNavigate();
  const [wizard] = useState(() => crypto.randomUUID());
  // The entries of the user are gone after a reload, or when the user returns from another page.
  const isStale = stepOf(location) > 0 && (location.state as StepState).wizard !== wizard;
  const step = isStale ? 0 : stepOf(location);

  // The entry that is about to be left. A double click must not go two steps.
  const leaving = useRef<string>(undefined);
  useEffect(() => {
    leaving.current = undefined;
  }, [location.key]);

  const go = (offset: number): void => {
    if (offset === 0 || leaving.current === location.key) {
      return;
    }
    leaving.current = location.key;
    if (offset < 0) {
      void navigate(offset);
    } else {
      const {pathname, search, state} = location;
      void navigate({pathname, search}, {state: {...(state as object | null), step: step + offset, wizard}});
    }
  };

  // Back to the first step, which removes the need to go through the old ones.
  const staleSteps = isStale ? stepOf(location) : 0;
  const isReturning = useRef(false);
  useEffect(() => {
    // Only once, also when React runs the effect twice during development.
    if (staleSteps > 0 && !isReturning.current) {
      isReturning.current = true;
      void navigate(-staleSteps);
    }
  }, [staleSteps, navigate]);

  return [step, next => go(next - step)];
}
