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
import {http, HttpResponse, type JsonBodyType} from 'msw';
import {expect, it} from 'vitest';
import {server} from '@/test/server';
import {openPage} from '@/test/render';

it('changes the role of a group binding', async () => {
  let sent: JsonBodyType;
  server.use(
    http.get('*/api/v2/projects/p1/groupbindings', () =>
      HttpResponse.json([{name: 'b1', group: 'platform', role: 'viewers'}]),
    ),
    http.patch('*/api/v2/projects/p1/groupbindings/b1', async ({request}) => {
      sent = (await request.json()) as JsonBodyType;
      return HttpResponse.json(sent);
    }),
  );
  const user = userEvent.setup();
  openPage('/projects/p1/groups');
  const edit = await screen.findByRole('button', {name: 'Edit group'});
  await waitFor(() => expect(edit).toBeEnabled());
  await user.click(edit);
  const dialog = await screen.findByRole('dialog');
  await user.click(within(dialog).getByRole('radio', {name: /Editor/}));
  await user.click(within(dialog).getByRole('button', {name: 'Save Changes'}));
  await waitFor(() => expect(sent).toEqual({group: 'platform', role: 'editors'}));
});
