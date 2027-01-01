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

import {http, HttpResponse} from 'msw';
import {beforeEach, expect, it, vi} from 'vitest';
import {server} from '@/test/server';
import {partSizeOf, uploadFiles, type S3Target} from './s3';

const target: S3Target = {
  endpoint: 'https://s3.example.com:9000',
  region: 'eu-central-1',
  bucket: 'bucket',
  accessKeyId: 'AKID',
  secretAccessKey: 'secret',
};
const OBJECT = 'https://s3.example.com:9000/bucket/dir/file';
let requests: string[];

/** Method, the parameters that matter, and the body. The SDK adds its own `x-id`. */
function describe({method, url}: Request, body = ''): string {
  const names = ['uploads', 'partNumber', 'uploadId'];
  const query = [...new URL(url).searchParams].filter(([name]) => names.includes(name)).sort();
  return `${method} ?${new URLSearchParams(query)} ${body}`;
}

const file = (content: string): File => new File([content], 'file');

beforeEach(() => {
  requests = [];
  server.use(
    http.all(OBJECT, async ({request}) => {
      const {searchParams} = new URL(request.url);
      const body = await request.text();
      requests.push(describe(request, body));
      expect(request.headers.get('authorization')).toContain('Credential=AKID/');
      expect(request.headers.get('authorization')).toContain('/eu-central-1/s3/');
      if (searchParams.has('uploads')) {
        return HttpResponse.xml('<R xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><UploadId>u1</UploadId></R>');
      }
      return new HttpResponse('<R/>', {headers: {ETag: `"${body}"`}});
    }),
  );
});

it('uploads a small file at once and reports the progress', async () => {
  const onProgress = vi.fn();
  const upload = {key: 'dir/file', file: file('abc')};
  await uploadFiles(target, [upload], new AbortController().signal, onProgress);
  expect(requests).toEqual(['PUT ? abc']);
  expect(onProgress.mock.calls.map(([bytes]) => bytes)).toEqual([0, 3]);
});

it('uploads a large file in parts', async () => {
  const upload = {key: 'dir/file', file: file('abcde')};
  await uploadFiles(target, [upload], new AbortController().signal, () => undefined, 2);
  expect(requests[0]).toBe('POST ?uploads= ');
  expect(requests.slice(1, 4).sort()).toEqual([
    'PUT ?partNumber=1&uploadId=u1 ab',
    'PUT ?partNumber=2&uploadId=u1 cd',
    'PUT ?partNumber=3&uploadId=u1 e',
  ]);
  expect(requests[4]).toMatch(/^POST \?uploadId=u1 /);
  const completed = new DOMParser().parseFromString(requests[4]!.slice(requests[4]!.indexOf('<')), 'text/xml');
  const parts = [...completed.querySelectorAll('Part')].map(part =>
    ['PartNumber', 'ETag'].map(name => part.querySelector(name)?.textContent),
  );
  expect(parts).toEqual([
    ['1', '"ab"'],
    ['2', '"cd"'],
    ['3', '"e"'],
  ]);
});

it('removes the parts when the upload fails', async () => {
  server.use(
    http.put(OBJECT, () => new HttpResponse(null, {status: 403})),
    http.delete(OBJECT, ({request}) => {
      requests.push(describe(request));
      return new HttpResponse(null, {status: 204});
    }),
  );
  const upload = {key: 'dir/file', file: file('abcde')};
  await expect(uploadFiles(target, [upload], new AbortController().signal, () => undefined, 2)).rejects.toThrow();
  expect(requests).toEqual(['POST ?uploads= ', 'DELETE ?uploadId=u1 ']);
});

it('is canceled during the last file, and removes its parts', async () => {
  const controller = new AbortController();
  server.use(
    http.put(OBJECT, () => {
      controller.abort();
      return new Promise<never>(() => undefined);
    }),
  );
  const upload = {key: 'dir/file', file: file('abcde')};
  await expect(uploadFiles(target, [upload], controller.signal, () => undefined, 2)).rejects.toThrow();
  expect(requests).toEqual(['POST ?uploads= ', 'DELETE ?uploadId=u1 ']);
});

it('cancels the other parts before it removes them', async () => {
  const canceled: string[] = [];
  server.use(
    http.put(OBJECT, ({request}) => {
      const part = new URL(request.url).searchParams.get('partNumber')!;
      if (part === '2') {
        return new HttpResponse(null, {status: 403});
      }
      return new Promise<never>(() => request.signal.addEventListener('abort', () => canceled.push(part)));
    }),
    http.delete(OBJECT, () => {
      requests.push(`DELETE after ${canceled.toSorted().join()}`);
      return new HttpResponse(null, {status: 204});
    }),
  );
  const upload = {key: 'dir/file', file: file('abcde')};
  await expect(uploadFiles(target, [upload], new AbortController().signal, () => undefined, 2)).rejects.toThrow();
  expect(requests).toEqual(['POST ?uploads= ', 'DELETE after 1,3']);
});

it('uses larger parts for files that would need too many', () => {
  const MIB = 1024 ** 2;
  expect(partSizeOf(500 * MIB)).toBe(100 * MIB);
  for (const size of [1000 * 1024 * MIB, 1024 ** 4]) {
    expect(Math.ceil(size / partSizeOf(size))).toBeLessThanOrEqual(10_000);
  }
});
