//go:build ee

/*
                  Kubermatic Enterprise Read-Only License
                         Version 1.0 ("KERO-1.0”)
                     Copyright © 2025 Kubermatic GmbH

   1.	You may only view, read and display for studying purposes the source
      code of the software licensed under this license, and, to the extent
      explicitly provided under this license, the binary code.
   2.	Any use of the software which exceeds the foregoing right, including,
      without limitation, its execution, compilation, copying, modification
      and distribution, is expressly prohibited.
   3.	THE SOFTWARE IS PROVIDED “AS IS”, WITHOUT WARRANTY OF ANY KIND,
      EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
      MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
      IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY
      CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT,
      TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE
      SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

   END OF TERMS AND CONDITIONS
*/

package policybinding

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"

	"github.com/gorilla/mux"

	apiv1 "k8c.io/dashboard/v2/pkg/api/v1"
	apiv2 "k8c.io/dashboard/v2/pkg/api/v2"
	"k8c.io/dashboard/v2/pkg/ee/kyverno/permission"
	policytemplate "k8c.io/dashboard/v2/pkg/ee/kyverno/policy-template"
	"k8c.io/dashboard/v2/pkg/handler/middleware"
	"k8c.io/dashboard/v2/pkg/handler/v1/common"
	"k8c.io/dashboard/v2/pkg/provider"
	kubermaticv1 "k8c.io/kubermatic/sdk/v2/apis/kubermatic/v1"
	utilerrors "k8c.io/kubermatic/v2/pkg/util/errors"

	apierrors "k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/types"
)

// listPolicyBindingReq defines HTTP request for getting a list of policy bindings
// swagger:parameters listPolicyBinding
type listPolicyBindingReq struct {
	common.ProjectReq
	// in: path
	// required: true
	ClusterID string `json:"cluster_id"`
}

func (req listPolicyBindingReq) GetSeedCluster() apiv1.SeedCluster {
	return apiv1.SeedCluster{
		ClusterID: req.ClusterID,
	}
}

// getPolicyBindingReq defines HTTP request for getting a policy binding
// swagger:parameters getPolicyBinding
type getPolicyBindingReq struct {
	common.ProjectReq
	// in: path
	// required: true
	ClusterID string `json:"cluster_id"`
	// in: path
	// required: true
	PolicyBindingName string `json:"binding_name"`
}

func (req getPolicyBindingReq) GetSeedCluster() apiv1.SeedCluster {
	return apiv1.SeedCluster{
		ClusterID: req.ClusterID,
	}
}

// createPolicyBindingReq defines HTTP request for creating a policy binding
// swagger:parameters createPolicyBinding
type createPolicyBindingReq struct {
	common.ProjectReq
	// in: path
	// required: true
	ClusterID string `json:"cluster_id"`
	// in: body
	// required: true
	Body createPolicyBindingBody
}

func (req createPolicyBindingReq) GetSeedCluster() apiv1.SeedCluster {
	return apiv1.SeedCluster{
		ClusterID: req.ClusterID,
	}
}

// patchPolicyBindingReq defines HTTP request for patching a policy binding
// swagger:parameters patchPolicyBinding
type patchPolicyBindingReq struct {
	common.ProjectReq
	// in: path
	// required: true
	ClusterID string `json:"cluster_id"`
	// in: path
	// required: true
	PolicyBindingName string `json:"binding_name"`
	// in: body
	// required: true
	Body patchPolicyBindingBody `json:"body"`
}

func (req patchPolicyBindingReq) GetSeedCluster() apiv1.SeedCluster {
	return apiv1.SeedCluster{
		ClusterID: req.ClusterID,
	}
}

// deletePolicyBindingReq defines HTTP request for deleting a policy binding
// swagger:parameters deletePolicyBinding
type deletePolicyBindingReq struct {
	common.ProjectReq
	// in: path
	// required: true
	ClusterID string `json:"cluster_id"`
	// in: path
	// required: true
	PolicyBindingName string `json:"binding_name"`
}

func (req deletePolicyBindingReq) GetSeedCluster() apiv1.SeedCluster {
	return apiv1.SeedCluster{
		ClusterID: req.ClusterID,
	}
}

type createPolicyBindingBody struct {
	Name string                         `json:"name"`
	Spec kubermaticv1.PolicyBindingSpec `json:"spec"`
}

type patchPolicyBindingBody struct {
	Spec kubermaticv1.PolicyBindingSpec
}

func ListEndpoint(ctx context.Context, request interface{}, userInfoGetter provider.UserInfoGetter) (interface{}, error) {
	req, ok := request.(listPolicyBindingReq)
	if !ok {
		return nil, utilerrors.NewBadRequest("invalid request")
	}

	user, err := userInfoGetter(ctx, req.ProjectID)

	if err != nil {
		return nil, common.KubernetesErrorToHTTPError(err)
	}

	if err := permission.RequireRead(user, req.ProjectID, "list policy bindings"); err != nil {
		return nil, err
	}

	cluster, err := getProjectCluster(ctx, req.ProjectID, req.ClusterID)
	if err != nil {
		return nil, err
	}

	policyBindingProvider := ctx.Value(middleware.PolicyBindingProviderContextKey).(provider.PolicyBindingProvider)
	namespace := cluster.Status.NamespaceName

	policyBindingList, err := policyBindingProvider.List(ctx, user, namespace)
	if err != nil {
		return nil, common.KubernetesErrorToHTTPError(err)
	}

	res := []*apiv2.PolicyBinding{}
	for _, policyBinding := range policyBindingList.Items {
		res = append(res, &apiv2.PolicyBinding{
			Name:   policyBinding.Name,
			Spec:   policyBinding.Spec,
			Status: policyBinding.Status,
		})
	}

	return res, nil
}

func DecodeListPolicyBindingReq(ctx context.Context, r *http.Request) (interface{}, error) {
	var req listPolicyBindingReq

	pr, err := common.DecodeProjectRequest(ctx, r)
	if err != nil {
		return nil, err
	}

	req.ProjectReq = pr.(common.ProjectReq)

	clusterID, err := common.DecodeClusterID(ctx, r)
	if err != nil {
		return nil, err
	}
	req.ClusterID = clusterID

	return req, nil
}

func GetEndpoint(ctx context.Context, request interface{}, userInfoGetter provider.UserInfoGetter) (interface{}, error) {
	req, ok := request.(getPolicyBindingReq)
	if !ok {
		return nil, utilerrors.NewBadRequest("invalid request")
	}
	user, err := userInfoGetter(ctx, req.ProjectID)

	if err != nil {
		return nil, common.KubernetesErrorToHTTPError(err)
	}

	if err := permission.RequireRead(user, req.ProjectID, "get policy bindings"); err != nil {
		return nil, err
	}

	cluster, err := getProjectCluster(ctx, req.ProjectID, req.ClusterID)
	if err != nil {
		return nil, err
	}
	policyBindingProvider := ctx.Value(middleware.PolicyBindingProviderContextKey).(provider.PolicyBindingProvider)
	namespace := cluster.Status.NamespaceName
	policyBinding, err := policyBindingProvider.Get(ctx, user, namespace, req.PolicyBindingName)
	if err != nil {
		return nil, common.KubernetesErrorToHTTPError(err)
	}

	return &apiv2.PolicyBinding{
		Name:   policyBinding.Name,
		Spec:   policyBinding.Spec,
		Status: policyBinding.Status,
	}, nil
}

func DecodeGetPolicyBindingReq(ctx context.Context, r *http.Request) (interface{}, error) {
	var req getPolicyBindingReq

	pr, err := common.DecodeProjectRequest(ctx, r)
	if err != nil {
		return nil, err
	}

	req.ProjectReq = pr.(common.ProjectReq)

	clusterID, err := common.DecodeClusterID(ctx, r)
	if err != nil {
		return nil, err
	}
	req.ClusterID = clusterID

	req.PolicyBindingName = mux.Vars(r)["binding_name"]
	if req.PolicyBindingName == "" {
		return "", fmt.Errorf("'binding_name' parameter is required but was not provided")
	}

	return req, nil
}

func CreateEndpoint(ctx context.Context, request interface{}, userInfoGetter provider.UserInfoGetter) (interface{}, error) {
	req, ok := request.(createPolicyBindingReq)
	if !ok {
		return nil, utilerrors.NewBadRequest("invalid request")
	}
	userInfo, err := userInfoGetter(ctx, req.ProjectID)

	if err != nil {
		return nil, common.KubernetesErrorToHTTPError(err)
	}

	if err := permission.RequireWrite(userInfo, req.ProjectID, "create policy bindings"); err != nil {
		return nil, err
	}

	cluster, err := getProjectCluster(ctx, req.ProjectID, req.ClusterID)
	if err != nil {
		return nil, err
	}

	if err := checkPolicyTemplate(ctx, req.ProjectID, req.Body.Spec.PolicyTemplateRef.Name); err != nil {
		return nil, err
	}

	policyBindingSpec := req.Body.Spec.DeepCopy()

	namespace := cluster.Status.NamespaceName
	policyBinding := &kubermaticv1.PolicyBinding{
		ObjectMeta: metav1.ObjectMeta{
			Name:      req.Body.Name,
			Namespace: namespace,
		},
		Spec: *policyBindingSpec,
	}
	policyBindingProvider := ctx.Value(middleware.PolicyBindingProviderContextKey).(provider.PolicyBindingProvider)
	policyBinding, err = policyBindingProvider.Create(ctx, userInfo, policyBinding)
	if err != nil {
		return nil, common.KubernetesErrorToHTTPError(err)
	}

	return &apiv2.PolicyBinding{
		Name:   policyBinding.Name,
		Spec:   policyBinding.Spec,
		Status: policyBinding.Status,
	}, nil
}

func DecodeCreatePolicyBindingReq(ctx context.Context, r *http.Request) (interface{}, error) {
	var req createPolicyBindingReq
	pr, err := common.DecodeProjectRequest(ctx, r)
	if err != nil {
		return nil, err
	}

	req.ProjectReq = pr.(common.ProjectReq)

	clusterID, err := common.DecodeClusterID(ctx, r)
	if err != nil {
		return nil, err
	}
	req.ClusterID = clusterID

	if err := json.NewDecoder(r.Body).Decode(&req.Body); err != nil {
		return nil, err
	}

	return req, nil
}

func PatchEndpoint(ctx context.Context, request interface{}, userInfoGetter provider.UserInfoGetter) (interface{}, error) {
	req, ok := request.(patchPolicyBindingReq)
	if !ok {
		return nil, utilerrors.NewBadRequest("invalid request")
	}

	userInfo, err := userInfoGetter(ctx, req.ProjectID)

	if err != nil {
		return nil, common.KubernetesErrorToHTTPError(err)
	}

	if err := permission.RequireWrite(userInfo, req.ProjectID, "update policy bindings"); err != nil {
		return nil, err
	}

	cluster, err := getProjectCluster(ctx, req.ProjectID, req.ClusterID)
	if err != nil {
		return nil, err
	}

	if err := checkPolicyTemplate(ctx, req.ProjectID, req.Body.Spec.PolicyTemplateRef.Name); err != nil {
		return nil, err
	}

	policyBindingProvider := ctx.Value(middleware.PolicyBindingProviderContextKey).(provider.PolicyBindingProvider)

	policyBindingSpec := req.Body.Spec.DeepCopy()
	namespace := cluster.Status.NamespaceName

	existing, err := policyBindingProvider.Get(ctx, userInfo, namespace, req.PolicyBindingName)
	if err != nil {
		return nil, common.KubernetesErrorToHTTPError(err)
	}

	updated := existing.DeepCopy()
	updated.Spec = *policyBindingSpec

	updated, err = policyBindingProvider.Update(ctx, userInfo, updated)
	if err != nil {
		return nil, common.KubernetesErrorToHTTPError(err)
	}

	return &apiv2.PolicyBinding{
		Name:   updated.Name,
		Spec:   *updated.Spec.DeepCopy(),
		Status: updated.Status,
	}, nil
}

func DecodePatchPolicyBindingReq(ctx context.Context, r *http.Request) (interface{}, error) {
	var req patchPolicyBindingReq

	pr, err := common.DecodeProjectRequest(ctx, r)
	if err != nil {
		return nil, err
	}

	req.ProjectReq = pr.(common.ProjectReq)

	clusterID, err := common.DecodeClusterID(ctx, r)
	if err != nil {
		return nil, err
	}
	req.ClusterID = clusterID

	req.PolicyBindingName = mux.Vars(r)["binding_name"]
	if req.PolicyBindingName == "" {
		return "", fmt.Errorf("'binding_name' parameter is required but was not provided")
	}

	if err := json.NewDecoder(r.Body).Decode(&req.Body); err != nil {
		return nil, err
	}

	return req, nil
}

func DeleteEndpoint(ctx context.Context, request interface{}, userInfoGetter provider.UserInfoGetter) error {
	req, ok := request.(deletePolicyBindingReq)
	if !ok {
		return utilerrors.NewBadRequest("invalid request")
	}
	userInfo, err := userInfoGetter(ctx, req.ProjectID)

	if err != nil {
		return common.KubernetesErrorToHTTPError(err)
	}

	if err := permission.RequireWrite(userInfo, req.ProjectID, "delete policy bindings"); err != nil {
		return err
	}

	cluster, err := getProjectCluster(ctx, req.ProjectID, req.ClusterID)
	if err != nil {
		return err
	}

	policyBindingProvider := ctx.Value(middleware.PolicyBindingProviderContextKey).(provider.PolicyBindingProvider)

	namespace := cluster.Status.NamespaceName

	existing, err := policyBindingProvider.Get(ctx, userInfo, namespace, req.PolicyBindingName)
	if err != nil {
		if apierrors.IsNotFound(err) {
			return nil
		}
		return common.KubernetesErrorToHTTPError(err)
	}

	if err := policyBindingProvider.Delete(ctx, userInfo, existing); err != nil {
		return common.KubernetesErrorToHTTPError(err)
	}

	return nil
}

func DecodeDeletePolicyBindingReq(ctx context.Context, r *http.Request) (interface{}, error) {
	var req deletePolicyBindingReq

	pr, err := common.DecodeProjectRequest(ctx, r)
	if err != nil {
		return nil, err
	}

	req.ProjectReq = pr.(common.ProjectReq)

	clusterID, err := common.DecodeClusterID(ctx, r)
	if err != nil {
		return nil, err
	}
	req.ClusterID = clusterID

	req.PolicyBindingName = mux.Vars(r)["binding_name"]
	if req.PolicyBindingName == "" {
		return "", fmt.Errorf("'binding_name' parameter is required but was not provided")
	}

	return req, nil
}

// getProjectCluster returns the cluster if it belongs to the project, otherwise 404 like the other
// cluster endpoints. It reads the cluster with the seed admin client that SetPrivilegedClusterProvider
// put into the context. The caller's project role is checked before, so membership is already known.
func getProjectCluster(ctx context.Context, projectID, clusterID string) (*kubermaticv1.Cluster, error) {
	privilegedClusterProvider := ctx.Value(middleware.PrivilegedClusterProviderContextKey).(provider.PrivilegedClusterProvider)

	cluster := &kubermaticv1.Cluster{}
	if err := privilegedClusterProvider.GetSeedClusterAdminRuntimeClient().Get(ctx, types.NamespacedName{Name: clusterID}, cluster); err != nil {
		return nil, common.KubernetesErrorToHTTPError(err)
	}

	if cluster.Labels[kubermaticv1.ProjectIDLabelKey] != projectID {
		return nil, utilerrors.NewNotFound("cluster", clusterID)
	}

	// The seed controller sets the namespace shortly after the cluster is created. Without it,
	// a List would cover all namespaces.
	if cluster.Status.NamespaceName == "" {
		return nil, utilerrors.New(http.StatusConflict, fmt.Sprintf("cluster %q is not ready yet, its namespace has not been created", clusterID))
	}

	return cluster, nil
}

// checkPolicyTemplate returns 400 if the template does not exist or is not in the project's template list
// (GET /api/v2/policytemplates?project_id=...). Both cases return the same message, so a caller can't find
// out that a template of another project exists. The check applies to admins too.
func checkPolicyTemplate(ctx context.Context, projectID, templateName string) error {
	notFound := utilerrors.NewBadRequest("policy template %q not found", templateName)
	if templateName == "" {
		return notFound
	}

	// PolicyTemplates and Projects live on the master, the seed only has copies of the templates.
	masterClient := ctx.Value(middleware.PrivilegedClusterProviderContextKey).(provider.PrivilegedClusterProvider).GetMasterClient()

	template := &kubermaticv1.PolicyTemplate{}
	if err := masterClient.Get(ctx, types.NamespacedName{Name: templateName}, template); err != nil {
		if apierrors.IsNotFound(err) {
			return notFound
		}
		return common.KubernetesErrorToHTTPError(err)
	}
	// A template being deleted is about to disappear together with its bindings.
	if template.DeletionTimestamp != nil {
		return notFound
	}

	project := &kubermaticv1.Project{}
	if err := masterClient.Get(ctx, types.NamespacedName{Name: projectID}, project); err != nil {
		return common.KubernetesErrorToHTTPError(err)
	}

	if !policytemplate.IsVisibleToProject(template, project) {
		return notFound
	}

	return nil
}
