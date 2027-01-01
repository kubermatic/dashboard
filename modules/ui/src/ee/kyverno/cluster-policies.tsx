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
  Autocomplete,
  Button,
  Combobox,
  DataTable,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  type ColumnDef,
} from '@kubermatic/ui-kit';
import {Eye, Plus, Trash2} from '@kubermatic/ui-kit/icons';
import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query';
import {useState, type FormEvent, type ReactNode} from 'react';
import {
  createPolicyBinding,
  deletePolicyBinding,
  getClusterHealthV2,
  listPolicyBinding,
  type Cluster,
  type ClusterHealth,
  type PolicyBinding,
  type PolicyTemplate,
} from '@/api/generated';
import {POLL} from '@/api/query';
import {PageAction, RowAction} from '@/components/action-button';
import {DeleteDialog} from '@/components/delete-dialog';
import {FormDialog} from '@/components/form-dialog';
import {toYaml, YamlField} from '@/components/yaml-field';
import {useUserSettings} from '@/data/me';
import {isHealthy} from '@/lib/clusters';
import {notify} from '@/lib/notify';
import {NO_PERMISSION, usePermission} from '@/lib/permissions';
import {useNamespaces} from '../cluster-backups/data';
import {usePolicyTemplates} from './data';

const NOT_READY = 'The cluster and Kyverno must be running.';

const bindingsKey = (projectId: string, clusterId: string): string[] => ['policy-bindings', projectId, clusterId];
const templateOf = ({spec}: PolicyBinding): string => spec?.policyTemplateRef?.name ?? '';

interface ClusterKyvernoPoliciesProps {
  projectId: string;
  cluster: Cluster;
}

/** The policies of one cluster. Only for clusters with Kyverno. */
export function ClusterKyvernoPolicies({projectId, cluster}: ClusterKyvernoPoliciesProps): ReactNode {
  const clusterId = cluster.id!;
  const path = {project_id: projectId, cluster_id: clusterId};
  const can = usePermission(projectId);
  const mayCreate = can('kyvernopolicies', 'create');
  const mayDelete = can('kyvernopolicies', 'delete');
  const {itemsPerPage} = useUserSettings();
  const [adding, setAdding] = useState(false);
  const [shown, setShown] = useState<PolicyTemplate>();
  const [deleting, setDeleting] = useState<string>();

  const templates = usePolicyTemplates(projectId);
  const bindings = useQuery({
    queryKey: bindingsKey(projectId, clusterId),
    queryFn: async ({signal}) => (await listPolicyBinding({path, signal, throwOnError: true})).data as PolicyBinding[],
    refetchInterval: POLL.normal,
  });
  // The same query as in useClusterStates.
  const health = useQuery({
    queryKey: ['cluster-health', projectId, clusterId],
    queryFn: async ({signal}) => (await getClusterHealthV2({path, signal, throwOnError: true})).data as ClusterHealth,
    refetchInterval: POLL.overview,
    meta: {silent: true},
  }).data;
  const ready = !cluster.deletionTimestamp && isHealthy(cluster, health) && health?.kyverno === 'HealthStatusUp';

  const findTemplate = (binding: PolicyBinding): PolicyTemplate | undefined =>
    templates.data?.find(({name}) => name === templateOf(binding));
  const used = new Set(bindings.data?.map(templateOf));
  const available = (templates.data ?? []).filter(
    template => !used.has(template.name ?? '') && canSelect(template, cluster),
  );

  const columns: ColumnDef<PolicyBinding>[] = [
    {accessorKey: 'name', header: 'Name'},
    {id: 'category', header: 'Category', accessorFn: binding => findTemplate(binding)?.spec?.category ?? '-'},
    {
      id: 'namespace',
      header: 'Namespace',
      accessorFn: ({spec}) => spec?.kyvernoPolicyNamespace?.name ?? 'Not Namespaced Policy',
    },
    {
      id: 'actions',
      header: '',
      enableSorting: false,
      cell: ({row: {original: binding}}) => {
        const template = findTemplate(binding);
        return (
          <div className="flex justify-end gap-1">
            <RowAction
              label="View Template"
              icon={<Eye />}
              allowed={!!template}
              reason="Template not available"
              onClick={() => setShown(template)}
            />
            <RowAction
              label="Delete Policy"
              icon={<Trash2 />}
              allowed={mayDelete && ready && !template?.spec?.enforced}
              reason={!mayDelete ? NO_PERMISSION : template?.spec?.enforced ? 'The policy is enforced.' : NOT_READY}
              onClick={() => setDeleting(binding.name)}
            />
          </div>
        );
      },
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <PageAction
          label="Add Policy"
          icon={<Plus />}
          allowed={mayCreate && ready}
          reason={mayCreate ? NOT_READY : NO_PERMISSION}
          onClick={() => setAdding(true)}
        />
      </div>
      <DataTable
        data={bindings.data ?? []}
        columns={columns}
        getRowId={({name}) => name ?? ''}
        loading={bindings.isPending}
        error={bindings.data ? undefined : bindings.error}
        onRetry={() => void bindings.refetch()}
        emptyMessage="No policies available."
        enableSearch={false}
        initialSorting={[{id: 'name', desc: false}]}
        pageSize={itemsPerPage}
      />
      {adding && (
        <AddPolicyDialog
          projectId={projectId}
          clusterId={clusterId}
          templates={available}
          onClose={() => setAdding(false)}
        />
      )}
      {shown && <TemplateManifestDialog template={shown} onClose={() => setShown(undefined)} />}
      {deleting && (
        <DeleteDialog
          title="Delete Policy"
          description={
            <>
              Delete <b>{deleting}</b> policy?
            </>
          }
          onDelete={() => deletePolicyBinding({path: {...path, binding_name: deleting}, throwOnError: true})}
          success={`Deleting the ${deleting} policy`}
          invalidate={[bindingsKey(projectId, clusterId)]}
          onClose={() => setDeleting(undefined)}
        />
      )}
    </div>
  );
}

/** Like in the classic UI, one matching label is enough. */
function canSelect({spec}: PolicyTemplate, {labels}: Cluster): boolean {
  const wanted = Object.entries(spec?.target?.clusterSelector?.matchLabels ?? {});
  return wanted.length === 0 || wanted.some(([key, value]) => value && labels?.[key] === value);
}

interface AddPolicyDialogProps {
  projectId: string;
  clusterId: string;
  templates: PolicyTemplate[];
  onClose: () => void;
}

function AddPolicyDialog({projectId, clusterId, templates, onClose}: AddPolicyDialogProps): ReactNode {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [namespace, setNamespace] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const namespaces = useNamespaces(projectId, clusterId);
  const isNamespaced = !!templates.find(template => template.name === name)?.spec?.namespacedPolicy;
  const error = (value: string): string | undefined => (submitted && !value ? 'Required' : undefined);

  const add = useMutation({
    mutationFn: () =>
      createPolicyBinding({
        path: {project_id: projectId, cluster_id: clusterId},
        body: {
          name,
          spec: {policyTemplateRef: {name}, ...(isNamespaced && {kyvernoPolicyNamespace: {name: namespace}})},
        },
        throwOnError: true,
      }),
    onSuccess: () => {
      notify.success(`Created the ${name} policy`);
      void queryClient.invalidateQueries({queryKey: bindingsKey(projectId, clusterId)});
      onClose();
    },
  });

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    setSubmitted(true);
    if (name && (!isNamespaced || namespace)) {
      add.mutate();
    }
  };

  return (
    <FormDialog title="Add Policy" submitLabel="Add" busy={add.isPending} onSubmit={submit} onClose={onClose}>
      <Field label="Policy Template" required error={error(name)}>
        <Combobox
          options={templates.map(template => template.name ?? '')}
          value={name || null}
          placeholder={templates.length === 0 ? 'No Policy Templates Available' : undefined}
          clearable={false}
          onValueChange={value => setName(value ?? '')}
        />
      </Field>
      {isNamespaced && (
        <Field
          label="Namespace"
          description="Namespace specifies where the Kyverno policy will be deployed"
          required
          error={error(namespace)}
        >
          <Autocomplete
            options={namespaces.data ?? []}
            value={namespace}
            loading={namespaces.isPending}
            onValueChange={setNamespace}
          />
        </Field>
      )}
    </FormDialog>
  );
}

function TemplateManifestDialog({template, onClose}: {template: PolicyTemplate; onClose: () => void}): ReactNode {
  const {title, description, category, policySpec} = template.spec ?? {};
  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>{template.name} Policy Template</DialogTitle>
        </DialogHeader>
        <DialogBody>
          <YamlField
            label="Manifest"
            // Without undefined values, which YAML cannot represent.
            value={toYaml(
              JSON.parse(JSON.stringify({name: template.name, spec: {title, description, category, policySpec}})),
            )}
            rows={18}
            readOnly
          />
        </DialogBody>
        <DialogFooter>
          <Button onClick={onClose}>Got It</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
