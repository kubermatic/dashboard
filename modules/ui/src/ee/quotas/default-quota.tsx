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

import {Field, NumberInput, Section} from '@kubermatic/ui-kit';
import {useState, type ReactNode} from 'react';
import {useLoadedAdminSettings, usePatchAdminSettings} from '@/data/settings';
import {LIMITS} from './data';

/** The quota of all projects without an own one. Every change is saved at once. */
export function DefaultQuota(): ReactNode {
  const settings = useLoadedAdminSettings();
  const {patch} = usePatchAdminSettings();
  return (
    <Section
      title="Default Project Quota"
      description="Default Project Quota is applied to every project. To override the default quota for a project, create a Resource Quota for the project."
    >
      <div className="grid gap-4 sm:grid-cols-3">
        {LIMITS.map(([key, label]) => (
          <Limit
            key={key}
            label={label}
            value={settings?.defaultQuota?.quota?.[key]}
            disabled={!settings}
            onSave={value => patch({defaultQuota: {quota: {[key]: value}}})}
          />
        ))}
      </div>
    </Section>
  );
}

interface LimitProps {
  label: string;
  value?: number;
  disabled: boolean;
  /** Null removes the limit. */
  onSave: (value: number | null) => void;
}

function Limit({label, value, disabled, onSave}: LimitProps): ReactNode {
  // Undefined while the user is not typing, so that changes by others arrive.
  const [draft, setDraft] = useState<number | null>();
  return (
    <Field label={label}>
      <NumberInput
        value={draft === undefined ? (value ?? null) : draft}
        min={0}
        disabled={disabled}
        format={{useGrouping: false, maximumFractionDigits: 6}}
        onValueChange={next => setDraft(next)}
        onValueCommitted={next => {
          setDraft(undefined);
          // Zero means no limit too.
          if ((next ?? 0) !== (value ?? 0)) {
            onSave(next);
          }
        }}
      />
    </Field>
  );
}
