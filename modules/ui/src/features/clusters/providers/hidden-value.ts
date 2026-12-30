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

import {useEffect} from 'react';
import {useFormContext, useWatch} from 'react-hook-form';

/** Puts something into the form that its schema has to know, such as a rule of the datacenter. */
export function useHiddenValue(name: string, value: boolean): void {
  const {control, setValue} = useFormContext();
  const current: unknown = useWatch({control, name});
  useEffect(() => {
    if (current !== value) {
      setValue(name, value);
    }
  }, [current, value, name, setValue]);
}
