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

import {describe, expect, it} from 'vitest';
import {isAllowed, roleInProject, roleName} from './permissions';

const user = {
  projects: [
    {id: 'p1', group: 'viewers'},
    {id: 'p1', group: 'editors'},
    {id: 'p2', group: 'owners'},
  ],
};

describe('roleInProject', () => {
  it('uses the most powerful role in this project', () => {
    expect(roleInProject(user, 'p1')).toBe('editors');
    expect(roleInProject(user, 'p3')).toBe('');
  });

  it('treats a global viewer as a viewer without lowering a stronger role', () => {
    expect(roleInProject({isGlobalViewer: true}, 'p1')).toBe('viewers');
    expect(roleInProject({...user, isGlobalViewer: true}, 'p2')).toBe('owners');
  });
});

it('names groups that have a project suffix', () => {
  expect(roleName('projectmanagers-x7k2')).toBe('Project Manager');
  expect(roleName('unknown')).toBe('');
});

describe('isAllowed', () => {
  const config = {members: {view: true, delete: false}};

  it('follows the configuration', () => {
    expect(isAllowed(user, config, 'members', 'view')).toBe(true);
    expect(isAllowed(user, config, 'members', 'delete')).toBe(false);
    expect(isAllowed(user, config, 'members', 'edit')).toBe(false);
  });

  it('leaves the decision to the API when there is no rule', () => {
    expect(isAllowed(user, config, 'clusters', 'delete')).toBe(true);
    expect(isAllowed(user, undefined, 'members', 'delete')).toBe(true);
  });

  it('allows administrators everything and unknown users nothing', () => {
    expect(isAllowed({isAdmin: true}, config, 'members', 'delete')).toBe(true);
    expect(isAllowed(undefined, undefined, 'members', 'view')).toBe(false);
  });
});
