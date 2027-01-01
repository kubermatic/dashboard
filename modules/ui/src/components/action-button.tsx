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

import {Button, MenuItem, TooltipContent, TooltipRoot, TooltipTrigger} from '@kubermatic/ui-kit';
import type {ReactNode} from 'react';
import {NO_PERMISSION} from '@/lib/permissions';

interface ActionButtonProps {
  id?: string;
  label: string;
  icon: ReactNode;
  allowed: boolean;
  /** Why the action is not available. */
  reason?: string;
  onClick: () => void;
}

interface PageActionProps extends ActionButtonProps {
  /** For actions beside the main one. */
  secondary?: boolean;
}

/** The main action of a page, for example "Add Member". */
export function PageAction(props: PageActionProps): ReactNode {
  const {id, label, icon, allowed, reason = NO_PERMISSION, secondary, onClick} = props;
  return (
    <Explained text={allowed ? undefined : reason}>
      <Button id={id} variant={secondary ? 'outline' : 'default'} disabled={!allowed} onClick={onClick}>
        {icon}
        {label}
      </Button>
    </Explained>
  );
}

/** An icon button in a table row. The label is its accessible name and its tooltip. */
export function RowAction({id, label, icon, allowed, reason = NO_PERMISSION, onClick}: ActionButtonProps): ReactNode {
  return (
    <Explained text={allowed ? label : reason}>
      <Button
        id={id}
        variant="ghost"
        size="icon"
        aria-label={label}
        disabled={!allowed}
        onClick={event => {
          // The row itself may be clickable.
          event.stopPropagation();
          onClick();
        }}
      >
        {icon}
      </Button>
    </Explained>
  );
}

// A disabled button receives no pointer events, so the tooltip belongs to an element around it.
// The element is there without a text too. Otherwise the button would be replaced, and lose the focus,
// at the moment the permissions arrive.
interface MenuActionProps extends Omit<ActionButtonProps, 'icon'> {
  destructive?: boolean;
}

/** An entry of a menu. */
export function MenuAction(props: MenuActionProps): ReactNode {
  const {id, label, allowed, reason = NO_PERMISSION, destructive, onClick} = props;
  return (
    <Explained text={allowed ? undefined : reason} className="block">
      <MenuItem id={id} variant={destructive ? 'destructive' : 'default'} disabled={!allowed} onClick={onClick}>
        <span>{label}</span>
      </MenuItem>
    </Explained>
  );
}

interface ExplainedProps {
  text?: string;
  className?: string;
  children: ReactNode;
}

function Explained({text, className = 'inline-flex', children}: ExplainedProps): ReactNode {
  return (
    <TooltipRoot disabled={!text}>
      <TooltipTrigger render={<span className={className} />}>{children}</TooltipTrigger>
      <TooltipContent>{text}</TooltipContent>
    </TooltipRoot>
  );
}
