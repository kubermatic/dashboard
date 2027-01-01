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

export interface Directory {
  name: string;
  /** Starts with a slash. */
  path: string;
  directories: Directory[];
  files: string[];
}

/** Turns the keys of an S3 bucket into directories. */
export function toTree(keys: readonly string[]): Directory {
  const root: Directory = {name: '', path: '', directories: [], files: []};
  const known = new Map([['', root]]);

  const directory = (path: string): Directory => {
    const existing = known.get(path);
    if (existing) {
      return existing;
    }
    const slash = path.lastIndexOf('/');
    const created = {name: path.slice(slash + 1), path, directories: [], files: []};
    known.set(path, created);
    directory(path.slice(0, slash)).directories.push(created);
    return created;
  };

  for (const key of keys) {
    const slash = key.lastIndexOf('/');
    const parent = slash < 0 ? root : directory(`/${key.slice(0, slash)}`);
    const file = key.slice(slash + 1);
    // Some tools create an empty object with a trailing slash for a directory.
    if (file) {
      parent.files.push(file);
    }
  }
  return root;
}
