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

import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
} from '@kubermatic/ui-kit';
import {Package} from '@kubermatic/ui-kit/icons';
import {useState, type ReactNode} from 'react';

export interface CatalogItem {
  name: string;
  title: string;
  description?: string;
  /** A data URL. */
  logo?: string;
}

interface CatalogDialogProps {
  title: string;
  description: ReactNode;
  items: CatalogItem[];
  searchLabel: string;
  emptyMessage: string;
  onSelect: (name: string) => void;
  onClose: () => void;
}

/** Selects something to install into a cluster: an application or an addon. */
export function CatalogDialog(props: CatalogDialogProps): ReactNode {
  const {title, description, items, searchLabel, emptyMessage, onSelect, onClose} = props;
  const [query, setQuery] = useState('');
  const matches = items.filter(item =>
    [item.name, item.title, item.description].some(text => text?.toLowerCase().includes(query.toLowerCase())),
  );
  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogBody className="flex flex-col gap-4">
          <Input
            type="search"
            aria-label={searchLabel}
            placeholder="Search"
            value={query}
            onChange={event => setQuery(event.target.value)}
          />
          <ul className="flex flex-col gap-2">
            {matches.map(item => (
              <li key={item.name}>
                <button
                  type="button"
                  aria-label={item.title}
                  className="w-full cursor-pointer rounded-md border p-3 text-left hover:bg-muted"
                  onClick={() => onSelect(item.name)}
                >
                  <CatalogEntry item={item} />
                </button>
              </li>
            ))}
          </ul>
          {matches.length === 0 && (
            <p className="text-sm text-muted-foreground">{query ? `No results for "${query}" found.` : emptyMessage}</p>
          )}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}

/** Logo, name and description. */
export function CatalogEntry({item, children}: {item: CatalogItem; children?: ReactNode}): ReactNode {
  const {title, description, logo} = item;
  return (
    <div className="flex items-center gap-4">
      <div className="flex w-16 shrink-0 justify-center">
        {logo ? (
          <img src={logo} alt="" className="max-h-12 max-w-16 object-contain" />
        ) : (
          <Package className="size-8 text-muted-foreground" />
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-1">
        <span className="font-medium">{title}</span>
        {description && <span className="text-sm text-muted-foreground">{description}</span>}
        {children}
      </div>
    </div>
  );
}
