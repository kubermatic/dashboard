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

import {screen, waitFor, within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {expect, it} from 'vitest';
import {openAdminPage} from '@/features/admin/test-helpers';
import {fill} from '@/test/forms';
import {answer, record} from '@/test/requests';

it('adds, edits and deletes an allowed registry', async () => {
  answer({
    '/api/v2/constrainttemplates': [],
    '/api/v2/allowedregistries': [{name: 'quay', spec: {registryPrefix: 'quay.io'}}],
  });
  const created = record('post', '/api/v2/allowedregistries');
  const patched = record('patch', '/api/v2/allowedregistries/quay');
  const deleted = record('delete', '/api/v2/allowedregistries/quay');
  const user = userEvent.setup();
  openAdminPage('/settings/opa');
  await user.click(await screen.findByRole('tab', {name: 'Allowed Registries'}));
  expect(await screen.findByRole('row', {name: /quay quay.io/})).toBeInTheDocument();

  await user.click(screen.getByRole('button', {name: 'Add Allowed Registry'}));
  let dialog = await screen.findByRole('dialog', {name: /^Add Allowed Registry$/i});
  await user.click(within(dialog).getByRole('button', {name: 'Add Allowed Registry'}));
  expect(await within(dialog).findAllByText('Required')).toHaveLength(2);
  await fill(user, dialog, /^Name/, 'docker');
  await fill(user, dialog, /^Registry Prefix/, 'docker.io');
  await user.click(within(dialog).getByRole('button', {name: 'Add Allowed Registry'}));
  await waitFor(() => expect(dialog).not.toBeInTheDocument());
  expect(created[0]?.body).toEqual({name: 'docker', spec: {registryPrefix: 'docker.io'}});

  await user.click(screen.getByRole('button', {name: 'Edit allowed registry'}));
  dialog = await screen.findByRole('dialog', {name: /^Edit allowed registry$/i});
  await fill(user, dialog, /^Registry Prefix/, 'quay.io/kubermatic');
  await user.click(within(dialog).getByRole('button', {name: 'Save Changes'}));
  await waitFor(() => expect(dialog).not.toBeInTheDocument());
  expect(patched[0]?.body).toEqual({name: 'quay', spec: {registryPrefix: 'quay.io/kubermatic'}});

  await user.click(screen.getByRole('button', {name: 'Delete allowed registry'}));
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', {name: 'Delete'}));
  expect(await screen.findByText('Deleting the quay allowed registry')).toBeInTheDocument();
  expect(deleted).toHaveLength(1);
});
