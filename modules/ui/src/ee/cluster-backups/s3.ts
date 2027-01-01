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

export interface S3Target {
  /** Undefined for AWS itself. */
  endpoint?: string;
  region?: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

export interface S3Upload {
  key: string;
  file: File;
}

const PART_SIZE = 100 * 1024 * 1024;
const PARALLEL_PARTS = 5;
/** S3 does not accept more for one file. */
const MAX_PARTS = 10_000;

/** Files that are too large for so many parts of the usual size get larger ones. */
export const partSizeOf = (fileSize: number, usual = PART_SIZE): number =>
  Math.max(usual, Math.ceil(fileSize / MAX_PARTS));

/**
 * Uploads files to S3 straight from the browser, one after the other. Rejects when one of them fails or when the signal
 * aborts.
 */
export async function uploadFiles(
  {endpoint, region = 'us-east-1', bucket: Bucket, accessKeyId, secretAccessKey}: S3Target,
  uploads: readonly S3Upload[],
  signal: AbortSignal,
  onProgress: (uploadedBytes: number, file: File) => void,
  partSize = PART_SIZE,
): Promise<void> {
  // The SDK is large, and only this function needs it.
  const s3 = await import('@aws-sdk/client-s3');
  const client = new s3.S3Client({
    endpoint,
    region,
    credentials: {accessKeyId, secretAccessKey},
    forcePathStyle: true,
  });
  const options = {abortSignal: signal};
  const read = async (blob: Blob): Promise<Uint8Array> => new Uint8Array(await blob.arrayBuffer());

  const uploadParts = async (Key: string, file: File, onPart: (bytes: number) => void): Promise<void> => {
    const size = partSizeOf(file.size, partSize);
    const {UploadId} = await client.send(new s3.CreateMultipartUploadCommand({Bucket, Key}), options);
    const failed = new AbortController();
    const partOptions = {abortSignal: AbortSignal.any([signal, failed.signal])};
    try {
      const count = Math.ceil(file.size / size);
      const parts: {ETag: string; PartNumber: number}[] = [];
      while (parts.length < count) {
        const batch = Array.from({length: Math.min(PARALLEL_PARTS, count - parts.length)}, async (_, i) => {
          const index = parts.length + i;
          const Body = await read(file.slice(index * size, (index + 1) * size));
          const part = {Bucket, Key, UploadId, Body, PartNumber: index + 1};
          const {ETag} = await client.send(new s3.UploadPartCommand(part), partOptions);
          if (!ETag) {
            throw new Error('The CORS rules of the bucket must expose the ETag header.');
          }
          return {ETag, PartNumber: index + 1};
        });
        try {
          parts.push(...(await Promise.all(batch)));
        } catch (error) {
          // S3 keeps a part that arrives after the cleanup.
          failed.abort();
          await Promise.allSettled(batch);
          throw error;
        }
        onPart(Math.min(parts.length * size, file.size));
      }
      const MultipartUpload = {Parts: parts};
      await client.send(new s3.CompleteMultipartUploadCommand({Bucket, Key, UploadId, MultipartUpload}), options);
    } catch (error) {
      // Unfinished parts cost money. The original error matters more than one of the cleanup.
      await client.send(new s3.AbortMultipartUploadCommand({Bucket, Key, UploadId})).catch(() => undefined);
      throw error;
    }
  };

  let done = 0;
  for (const {key, file} of uploads) {
    // The SDK only looks at the signal while it sends something.
    signal.throwIfAborted();
    onProgress(done, file);
    if (file.size <= partSize) {
      await client.send(new s3.PutObjectCommand({Bucket, Key: key, Body: await read(file)}), options);
    } else {
      const before = done;
      await uploadParts(key, file, bytes => onProgress(before + bytes, file));
    }
    done += file.size;
    onProgress(done, file);
  }
}
