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

import {Meter} from '@kubermatic/ui-kit';
import type {ReactNode} from 'react';

const WARNING = 70;
const FULL = 100;

interface LimitMeterProps {
  label: string;
  /** Only for screen readers. */
  hideLabel?: boolean;
  used?: number;
  limit?: number;
  unit?: string;
}

/** The used part of a limit, in the colour of its state. */
export function LimitMeter({label, hideLabel, used = 0, limit = 0, unit = ''}: LimitMeterProps): ReactNode {
  const percentage = limit > 0 ? (used / limit) * FULL : used > 0 ? FULL : 0;
  return (
    <Meter
      {...(hideLabel ? {'aria-label': label} : {label})}
      value={Math.min(percentage, FULL)}
      valueText={`${used} / ${limit}${unit}`}
      tone={percentage >= FULL ? 'error' : percentage >= WARNING ? 'warning' : 'default'}
    />
  );
}
