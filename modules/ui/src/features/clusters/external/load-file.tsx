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

import {Button} from '@kubermatic/ui-kit';
import {Upload} from '@kubermatic/ui-kit/icons';
import {useRef, type ReactNode} from 'react';
import {useFormContext} from 'react-hook-form';

/** Fills a text field of the form with the content of a file. */
export function LoadFile({name, what}: {name: string; what: string}): ReactNode {
  const {setValue} = useFormContext();
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        hidden
        aria-label={`File with the ${what}`}
        onChange={event => {
          const file = event.target.files?.[0];
          // The same file can be chosen again after it was changed.
          event.target.value = '';
          void file?.text().then(text => setValue(name, text, {shouldValidate: true, shouldDirty: true}));
        }}
      />
      <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => input.current?.click()}>
        <Upload />
        Load {what} from a file
      </Button>
    </>
  );
}
