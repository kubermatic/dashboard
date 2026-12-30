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

import {screen, waitFor} from '@testing-library/react';
import {http, HttpResponse} from 'msw';
import {expect, it} from 'vitest';
import {ME, server, signedInAs} from '@/test/server';
import {openPage} from '@/test/render';

const QUOTA = {
  name: 'project-p1',
  subjectName: 'p1',
  quota: {cpu: 10, memory: 20},
  status: {globalUsage: {cpu: 12, memory: 15}},
};

it('shows the used part of every limit', async () => {
  server.use(http.get('*/api/v2/projects/p1/quota', () => HttpResponse.json(QUOTA)));
  openPage('/projects/p1/overview');
  expect(await screen.findByRole('meter', {name: 'CPU'})).toHaveAttribute('aria-valuetext', '12 / 10');
  expect(screen.getByRole('meter', {name: 'Memory'})).toHaveAttribute('aria-valuetext', '15 / 20 GB');
  expect(screen.queryByRole('meter', {name: 'Disk'})).not.toBeInTheDocument();
});

it('finds the quota of the project in the list for administrators', async () => {
  server.use(
    signedInAs({...ME, isAdmin: true, projects: []}),
    http.get('*/api/v2/quotas', () => HttpResponse.json([{...QUOTA, subjectName: 'p2', quota: {cpu: 1}}, QUOTA])),
  );
  openPage('/projects/p1/overview');
  expect(await screen.findByRole('meter', {name: 'CPU'})).toHaveAttribute('aria-valuetext', '12 / 10');
});

it('shows nothing without a quota', async () => {
  openPage('/projects/p1/overview');
  await screen.findByRole('heading', {name: 'Shop'});
  await waitFor(() => expect(screen.getAllByText('No clusters available.')).not.toHaveLength(0));
  expect(screen.queryByText('Project Quota')).not.toBeInTheDocument();
});
