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

import {
  Alert,
  Button,
  Code,
  ConfirmDialog,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  Input,
  Progress,
} from '@kubermatic/ui-kit';
import {FolderOpen, Upload} from '@kubermatic/ui-kit/icons';
import {useMutation} from '@tanstack/react-query';
import {useEffect, useRef, useState, type FormEvent, type ReactNode} from 'react';
import {getClusterBackupStorageLocationCredentials} from '@/api/generated';
import {useAppConfig} from '@/config/config';
import {docsUrl} from '@/lib/docs';
import {notify} from '@/lib/notify';
import {useStorageLocations} from './data';
import {uploadFiles, type S3Upload} from './s3';
import {StorageLocationField} from './storage-location-field';

const MAX_FILE_SIZE = 1024 ** 4;

const FAILED =
  'Upload to S3 failed. Some files may have been uploaded and won’t be removed automatically, please delete them ' +
  'manually from your S3 bucket or retry the upload to overwrite them.';

interface Values {
  location: string;
  directory: string;
  backups: File[];
  kopia: File[];
}

/** Uploads backups from the user's computer to the bucket of a storage location, without going through the API. */
export function UploadDialog({projectId, onClose}: {projectId: string; onClose: () => void}): ReactNode {
  const {config, version} = useAppConfig();
  const locations = useStorageLocations(projectId).data;
  const [values, setValues] = useState<Values>({location: '', directory: '', backups: [], kopia: []});
  const [progress, setProgress] = useState({percent: 0, file: ''});
  const [asking, setAsking] = useState(false);
  const controller = useRef<AbortController>(undefined);
  const change = (patch: Partial<Values>): void => setValues({...values, ...patch});

  const upload = useMutation({
    mutationFn: async (): Promise<'done' | 'failed' | 'canceled'> => {
      const {signal} = (controller.current = new AbortController());
      setProgress({percent: 0, file: ''});
      const path = {project_id: projectId, cbsl_name: values.location};
      const credentials = (await getClusterBackupStorageLocationCredentials({path, throwOnError: true})).data;
      if (signal.aborted) {
        return 'canceled';
      }
      const {config: s3, objectStorage} = locations?.find(({name}) => name === values.location)?.spec ?? {};
      const uploads = toUploads(projectId, values, objectStorage?.prefix);
      const total = uploads.reduce((sum, {file}) => sum + file.size, 0);
      try {
        await uploadFiles(
          {
            endpoint: s3?.s3Url,
            region: s3?.region || undefined,
            bucket: objectStorage?.bucket ?? '',
            accessKeyId: credentials?.accessKeyId ?? '',
            secretAccessKey: credentials?.secretAccessKey ?? '',
          },
          uploads,
          signal,
          (bytes, file) =>
            setProgress({percent: total ? Math.floor((bytes / total) * 100) : 0, file: file.webkitRelativePath}),
        );
        return 'done';
      } catch {
        return signal.aborted ? 'canceled' : 'failed';
      }
    },
    onSuccess: result => {
      setAsking(false);
      if (result === 'done') {
        notify.success('Backups uploaded successfully.');
        onClose();
      }
    },
  });
  const uploading = upload.isPending;
  const tooLarge = [...values.backups, ...values.kopia].some(({size}) => size > MAX_FILE_SIZE);
  const complete = values.location && values.directory && values.backups.length > 0 && values.kopia.length > 0;

  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    if (uploading) {
      const warn = (event: BeforeUnloadEvent): void => event.preventDefault();
      window.addEventListener('beforeunload', warn);
      return () => window.removeEventListener('beforeunload', warn);
    }
  }, [uploading]);

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    upload.mutate();
  };

  return (
    <Dialog open onOpenChange={open => !open && (uploading ? setAsking(true) : onClose())}>
      <DialogContent>
        <form noValidate onSubmit={submit} className="contents">
          <DialogHeader>
            <DialogTitle>Upload Backups</DialogTitle>
          </DialogHeader>
          <DialogBody className="flex flex-col gap-4">
            <StorageLocationField
              projectId={projectId}
              value={values.location}
              disabled={uploading}
              onChange={location => change({location})}
            />
            <Field
              label="Backup Directory Name"
              required
              description={
                <>
                  Specify name of the directory where these files will be uploaded to S3. This will create a
                  sub-directory within a parent directory named after the current project ID. To create nested
                  sub-directories, use the / separator (e.g. <Code>directory-1/sub-directory-1</Code>).
                </>
              }
            >
              <Input
                autoComplete="off"
                value={values.directory}
                disabled={uploading}
                onChange={event => change({directory: event.target.value})}
              />
            </Field>
            <Alert tone="info" title="Usage Guidelines">
              <p>
                Select the backup and kopia files to upload to the specified directory within the S3 bucket of the
                chosen backup storage location. Backup files will be placed in the backups directory, and kopia files in
                the kopia directory.
              </p>
              {!config.branding?.hide_documentation_links && (
                <p>
                  Please visit the{' '}
                  <a
                    className="underline"
                    href={docsUrl('tutorials-howtos/cluster-backup/', version)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    documentation
                  </a>{' '}
                  to learn more about cluster backups.
                </p>
              )}
              <p className="mt-2">
                <b>NOTE:</b> Please keep this window open until all files are uploaded. Closing it prematurely may
                result in unfinished multi-part uploads, which could incur additional storage charges.
              </p>
            </Alert>
            <DirectoryField
              label="Select Backups Directory"
              files={values.backups}
              disabled={uploading}
              onChange={backups => change({backups})}
            />
            <DirectoryField
              label="Select Kopia Directory"
              files={values.kopia}
              disabled={uploading}
              onChange={kopia => change({kopia})}
            />
            {uploading && <Progress value={progress.percent} showValue label={`Uploading ${progress.file}`} />}
            {upload.data === 'failed' && <Alert tone="error">{FAILED}</Alert>}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => (uploading ? setAsking(true) : onClose())}>
              Cancel
            </Button>
            <Button type="submit" disabled={!complete || tooLarge || uploading} aria-busy={uploading}>
              <Upload />
              Upload Backups
            </Button>
          </DialogFooter>
        </form>
        {asking && (
          <ConfirmDialog
            open
            tone="destructive"
            title="Cancel Backups Upload"
            description="Are you sure you want to cancel backups upload? This action won't remove the files which have finished uploading."
            confirmLabel="Cancel Upload"
            cancelLabel="Continue Upload"
            onConfirm={() => {
              controller.current?.abort();
              setAsking(false);
            }}
            onOpenChange={setAsking}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** `<prefix>/<project>/<directory>/backups/…` and `…/kopia/…`, without the name of the selected directory. */
function toUploads(projectId: string, {directory, backups, kopia}: Values, prefix?: string): S3Upload[] {
  const parent = `${prefix ? `${prefix}/` : ''}${projectId}/${directory}`;
  const toUpload = (files: File[], name: string): S3Upload[] =>
    files.map(file => ({key: [parent, name, ...file.webkitRelativePath.split('/').slice(1)].join('/'), file}));
  return [...toUpload(backups, 'backups'), ...toUpload(kopia, 'kopia')];
}

interface DirectoryFieldProps {
  label: string;
  files: File[];
  disabled: boolean;
  onChange: (files: File[]) => void;
}

function DirectoryField({label, files, disabled, onChange}: DirectoryFieldProps): ReactNode {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="flex flex-col gap-1 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <input
          ref={input}
          type="file"
          hidden
          aria-label={label}
          // React does not know this attribute. It makes the browser offer directories.
          {...{webkitdirectory: ''}}
          onChange={event => onChange([...(event.target.files ?? [])])}
        />
        <Button type="button" variant="outline" disabled={disabled} onClick={() => input.current?.click()}>
          <FolderOpen />
          {label}
        </Button>
        {files[0] && (
          <span>
            {files[0].webkitRelativePath.split('/')[0]} ({files.length} files selected)
          </span>
        )}
      </div>
      {files.some(({size}) => size > MAX_FILE_SIZE) && (
        <p role="alert" className="text-destructive">
          Selected directory contains files larger than the allowed size limit.
        </p>
      )}
    </div>
  );
}
