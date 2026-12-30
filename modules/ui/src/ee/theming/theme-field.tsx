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

import {Field, ToggleGroup, ToggleGroupItem} from '@kubermatic/ui-kit';
import type {ReactNode} from 'react';
import {useAppConfig} from '@/config/config';
import {usePatchUserSettings, useUserSettings} from '@/data/me';
import {availableThemes} from '@/lib/themes';

const SYSTEM = 'system';

export function ThemeField(): ReactNode {
  const {config} = useAppConfig();
  const {selectedTheme} = useUserSettings();
  const patch = usePatchUserSettings();
  if (config.enforced_theme) {
    return null;
  }
  const themes = availableThemes(config);
  const selected = themes.some(({name}) => name === selectedTheme) ? selectedTheme! : SYSTEM;
  return (
    <Field label="Theme">
      <ToggleGroup
        aria-label="Theme"
        className="flex-wrap"
        value={[selected]}
        // The API removes the setting when it receives null.
        onValueChange={([name]) =>
          name && patch({selectedTheme: name === SYSTEM ? (null as unknown as undefined) : name})
        }
      >
        <ToggleGroupItem value={SYSTEM}>System</ToggleGroupItem>
        {themes.map(({name, displayName}) => (
          <ToggleGroupItem key={name} value={name}>
            {displayName || name}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </Field>
  );
}
