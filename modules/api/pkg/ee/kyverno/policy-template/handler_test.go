//go:build ee

/*
                  Kubermatic Enterprise Read-Only License
                         Version 1.0 ("KERO-1.0”)
                     Copyright © 2026 Kubermatic GmbH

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

package policytemplate_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"

	apiv1 "k8c.io/dashboard/v2/pkg/api/v1"
	apiv2 "k8c.io/dashboard/v2/pkg/api/v2"
	"k8c.io/dashboard/v2/pkg/handler/test"
	"k8c.io/dashboard/v2/pkg/handler/test/hack"
	kubermaticv1 "k8c.io/kubermatic/sdk/v2/apis/kubermatic/v1"

	apierrors "k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/types"
	ctrlruntimeclient "sigs.k8s.io/controller-runtime/pkg/client"
)

const (
	userEmail = "bob@acme.com"
	projectA  = "foo-ID"
	projectB  = "bar-ID"
)

func genProject(name string, labels map[string]string) *kubermaticv1.Project {
	project := test.GenProject(name, kubermaticv1.ProjectActive, test.DefaultCreationTimestamp())
	project.Labels = labels
	return project
}

func genTemplate(name, visibility, projectID string, matchLabels map[string]string) *kubermaticv1.PolicyTemplate {
	template := &kubermaticv1.PolicyTemplate{
		ObjectMeta: metav1.ObjectMeta{Name: name},
		Spec: kubermaticv1.PolicyTemplateSpec{
			Title:       name,
			Description: name,
			Visibility:  visibility,
			ProjectID:   projectID,
		},
	}
	if matchLabels != nil {
		template.Spec.Target = &kubermaticv1.PolicyTemplateTarget{
			ProjectSelector: &metav1.LabelSelector{MatchLabels: matchLabels},
		}
	}
	return template
}

// genGlobalTemplate returns a Global template with the given project selector, nil for no target.
func genGlobalTemplate(name string, selector *metav1.LabelSelector) *kubermaticv1.PolicyTemplate {
	template := genTemplate(name, "Global", "", nil)
	if selector != nil {
		template.Spec.Target = &kubermaticv1.PolicyTemplateTarget{ProjectSelector: selector}
	}
	return template
}

// baseObjects returns two projects and templates of every kind.
func baseObjects() []ctrlruntimeclient.Object {
	return []ctrlruntimeclient.Object{
		genProject("foo", map[string]string{"team": "a"}),
		genProject("bar", map[string]string{"team": "b"}),
		genTemplate("pt-a", "Project", projectA, nil),
		genTemplate("pt-b", "Project", projectB, nil),
		genTemplate("pt-global-match", "Global", "", map[string]string{"team": "a"}),
		genTemplate("pt-global-nomatch", "Global", "", map[string]string{"team": "b"}),
		// only one of the two labels matches projectA, so it doesn't match
		genGlobalTemplate("pt-global-partial", &metav1.LabelSelector{MatchLabels: map[string]string{"team": "a", "env": "prod"}}),
		genGlobalTemplate("pt-global-expr", &metav1.LabelSelector{MatchExpressions: []metav1.LabelSelectorRequirement{
			{Key: "team", Operator: metav1.LabelSelectorOpIn, Values: []string{"a"}},
		}}),
		genGlobalTemplate("pt-global-all", nil),
		genTemplate("pt-cluster", "Cluster", "", nil),
	}
}

type caller struct {
	user *apiv1.User
	// roles maps a project to the caller's role in it, empty for a non-member or an admin
	roles map[string]string
}

var (
	admin           = caller{user: test.GenAPIAdminUser("john", "john@acme.com", true)}
	owner           = caller{user: test.GenAPIUser("bob", userEmail), roles: map[string]string{projectA: "owners"}}
	editor          = caller{user: test.GenAPIUser("bob", userEmail), roles: map[string]string{projectA: "editors"}}
	editorOfBoth    = caller{user: test.GenAPIUser("bob", userEmail), roles: map[string]string{projectA: "editors", projectB: "editors"}}
	viewer          = caller{user: test.GenAPIUser("bob", userEmail), roles: map[string]string{projectA: "viewers"}}
	pm              = caller{user: test.GenAPIUser("bob", userEmail), roles: map[string]string{projectA: "projectmanagers"}}
	nonMember       = caller{user: test.GenAPIUser("bob", userEmail)}
	templatesURL    = "/api/v2/policytemplates"
	projectAQuery   = "?project_id=" + projectA
	projectTemplate = func(name, projectID string) string {
		return `{"name":"` + name + `","spec":{"title":"t","description":"d","visibility":"Project","projectID":"` + projectID + `","target":{"projectSelector":{}}}}`
	}
)

func (c caller) objects() []ctrlruntimeclient.Object {
	objs := append(baseObjects(), test.APIUserToKubermaticUser(*c.user))
	for project, role := range c.roles {
		objs = append(objs, test.GenBinding(project, c.user.Email, role))
	}
	return objs
}

func TestPolicyTemplateEndpoints(t *testing.T) {
	t.Parallel()

	testcases := []struct {
		name         string
		caller       caller
		method       string
		url          string
		body         string
		httpStatus   int
		bodyContains string
		// listed are the template names a list must return, in any order
		listed []string
		// verify checks the master state after the request
		verify func(t *testing.T, masterClient ctrlruntimeclient.Client)
	}{
		// list
		{name: "editor lists the project's templates", caller: editor, method: http.MethodGet, url: templatesURL + projectAQuery, httpStatus: http.StatusOK, listed: []string{"pt-a", "pt-global-match", "pt-global-expr", "pt-global-all"}},
		{name: "viewer lists the project's templates", caller: viewer, method: http.MethodGet, url: templatesURL + projectAQuery, httpStatus: http.StatusOK, listed: []string{"pt-a", "pt-global-match", "pt-global-expr", "pt-global-all"}},
		{name: "admin without a project lists the Global templates", caller: admin, method: http.MethodGet, url: templatesURL, httpStatus: http.StatusOK, listed: []string{"pt-global-match", "pt-global-nomatch", "pt-global-partial", "pt-global-expr", "pt-global-all"}},
		{name: "non-admin without a project gets 400", caller: editor, method: http.MethodGet, url: templatesURL, httpStatus: http.StatusBadRequest},
		{name: "project manager cannot list", caller: pm, method: http.MethodGet, url: templatesURL + projectAQuery, httpStatus: http.StatusForbidden, bodyContains: "list policy templates"},
		{name: "non-member cannot list", caller: nonMember, method: http.MethodGet, url: templatesURL + projectAQuery, httpStatus: http.StatusForbidden, bodyContains: "doesn't belong to project"},

		// get
		{name: "viewer gets a template of the project", caller: viewer, method: http.MethodGet, url: templatesURL + "/pt-a" + projectAQuery, httpStatus: http.StatusOK, bodyContains: `"pt-a"`},
		{name: "editor gets a matching Global template", caller: editor, method: http.MethodGet, url: templatesURL + "/pt-global-match" + projectAQuery, httpStatus: http.StatusOK},
		{name: "editor gets 404 for a template of another project", caller: editor, method: http.MethodGet, url: templatesURL + "/pt-b" + projectAQuery, httpStatus: http.StatusNotFound, bodyContains: `policy template \"pt-b\" not found`},
		{name: "editor gets 404 for a Global template that doesn't match", caller: editor, method: http.MethodGet, url: templatesURL + "/pt-global-nomatch" + projectAQuery, httpStatus: http.StatusNotFound},
		{name: "editor gets a Global template matching with an expression", caller: editor, method: http.MethodGet, url: templatesURL + "/pt-global-expr" + projectAQuery, httpStatus: http.StatusOK},
		{name: "editor gets a Global template without a selector", caller: editor, method: http.MethodGet, url: templatesURL + "/pt-global-all" + projectAQuery, httpStatus: http.StatusOK},
		{name: "editor gets 404 for a Global template where only one label matches", caller: editor, method: http.MethodGet, url: templatesURL + "/pt-global-partial" + projectAQuery, httpStatus: http.StatusNotFound},
		{name: "editor gets 404 for a Cluster template", caller: editor, method: http.MethodGet, url: templatesURL + "/pt-cluster" + projectAQuery, httpStatus: http.StatusNotFound},
		{name: "editor gets 404 for a missing template", caller: editor, method: http.MethodGet, url: templatesURL + "/missing" + projectAQuery, httpStatus: http.StatusNotFound, bodyContains: `policy template \"missing\" not found`},
		{name: "admin without a project gets any template", caller: admin, method: http.MethodGet, url: templatesURL + "/pt-b", httpStatus: http.StatusOK},
		{name: "admin without a project gets 404 for a missing template", caller: admin, method: http.MethodGet, url: templatesURL + "/missing", httpStatus: http.StatusNotFound, bodyContains: `policy template \"missing\" not found`},
		{name: "project manager cannot get", caller: pm, method: http.MethodGet, url: templatesURL + "/pt-a" + projectAQuery, httpStatus: http.StatusForbidden},

		// create
		{
			name: "editor creates a Project template", caller: editor, method: http.MethodPost, url: templatesURL, body: projectTemplate("pt-new", projectA),
			httpStatus: http.StatusOK, verify: expectTemplate("pt-new", projectA),
		},
		{
			name: "owner creates a Project template", caller: owner, method: http.MethodPost, url: templatesURL, body: projectTemplate("pt-new", projectA),
			httpStatus: http.StatusOK, verify: expectTemplate("pt-new", projectA),
		},
		{
			name: "editor creates a template without target", caller: editor, method: http.MethodPost, url: templatesURL,
			body:       `{"name":"pt-new","spec":{"title":"t","description":"d","visibility":"Project","projectID":"` + projectA + `"}}`,
			httpStatus: http.StatusOK, verify: expectTemplate("pt-new", projectA),
		},
		{
			name: "viewer cannot create", caller: viewer, method: http.MethodPost, url: templatesURL, body: projectTemplate("pt-new", projectA),
			httpStatus: http.StatusForbidden, bodyContains: "create policy templates", verify: expectNoTemplate("pt-new"),
		},
		{
			name: "project manager cannot create", caller: pm, method: http.MethodPost, url: templatesURL, body: projectTemplate("pt-new", projectA),
			httpStatus: http.StatusForbidden, verify: expectNoTemplate("pt-new"),
		},
		{
			name: "editor cannot create in a project they don't belong to", caller: editor, method: http.MethodPost, url: templatesURL, body: projectTemplate("pt-new", projectB),
			httpStatus: http.StatusForbidden, bodyContains: "doesn't belong to project", verify: expectNoTemplate("pt-new"),
		},
		{
			name: "editor cannot create a Global template", caller: editor, method: http.MethodPost, url: templatesURL,
			body:       `{"name":"pt-new","spec":{"title":"t","description":"d","visibility":"Global","projectID":"` + projectA + `"}}`,
			httpStatus: http.StatusForbidden, bodyContains: "only admins can create policy templates with global visibility", verify: expectNoTemplate("pt-new"),
		},
		{
			name: "admin creating a Project template without a project gets 400", caller: admin, method: http.MethodPost, url: templatesURL,
			body:       `{"name":"pt-new","spec":{"title":"t","description":"d","visibility":"Project"}}`,
			httpStatus: http.StatusBadRequest, bodyContains: "ProjectID is required", verify: expectNoTemplate("pt-new"),
		},
		{
			name: "editor creating with a project and a project selector gets 400", caller: editor, method: http.MethodPost, url: templatesURL,
			body:       `{"name":"pt-new","spec":{"title":"t","description":"d","visibility":"Project","projectID":"` + projectA + `","target":{"projectSelector":{"matchLabels":{"team":"a"}}}}}`,
			httpStatus: http.StatusBadRequest, bodyContains: "cannot use projectSelector", verify: expectNoTemplate("pt-new"),
		},
		{
			name: "admin creates a Global template", caller: admin, method: http.MethodPost, url: templatesURL,
			body:       `{"name":"pt-new","spec":{"title":"t","description":"d","visibility":"Global"}}`,
			httpStatus: http.StatusOK, verify: expectTemplate("pt-new", ""),
		},

		// patch
		{
			name: "editor patches a template of the project", caller: editor, method: http.MethodPatch, url: templatesURL + "/pt-a",
			body:       `{"spec":{"title":"changed","description":"d","visibility":"Project","projectID":"` + projectA + `"}}`,
			httpStatus: http.StatusOK, verify: expectTemplateTitle("pt-a", "changed"),
		},
		{
			name: "viewer cannot patch", caller: viewer, method: http.MethodPatch, url: templatesURL + "/pt-a",
			body:       `{"spec":{"title":"changed","description":"d","visibility":"Project","projectID":"` + projectA + `"}}`,
			httpStatus: http.StatusForbidden, verify: expectTemplateTitle("pt-a", "pt-a"),
		},
		{
			name: "editor of both projects cannot move a template to the other project", caller: editorOfBoth, method: http.MethodPatch, url: templatesURL + "/pt-a",
			body:       `{"spec":{"title":"pt-a","description":"d","visibility":"Project","projectID":"` + projectB + `"}}`,
			httpStatus: http.StatusForbidden, bodyContains: "not allowed to move", verify: expectTemplate("pt-a", projectA),
		},
		{
			name: "editor cannot make a template Global", caller: editor, method: http.MethodPatch, url: templatesURL + "/pt-a",
			body:       `{"spec":{"title":"pt-a","description":"d","visibility":"Global","projectID":"` + projectA + `"}}`,
			httpStatus: http.StatusForbidden, bodyContains: "only admins", verify: expectTemplate("pt-a", projectA),
		},
		{
			name: "editor patching with a project and a project selector gets 400", caller: editor, method: http.MethodPatch, url: templatesURL + "/pt-a",
			body:       `{"spec":{"title":"changed","description":"d","visibility":"Project","projectID":"` + projectA + `","target":{"projectSelector":{"matchLabels":{"team":"a"}}}}}`,
			httpStatus: http.StatusBadRequest, bodyContains: "cannot use projectSelector", verify: expectTemplateTitle("pt-a", "pt-a"),
		},

		// delete
		{
			name: "editor deletes a template of the project", caller: editor, method: http.MethodDelete, url: templatesURL + "/pt-a" + projectAQuery,
			httpStatus: http.StatusOK, verify: expectNoTemplate("pt-a"),
		},
		{
			name: "editor cannot delete a template of another project", caller: editor, method: http.MethodDelete, url: templatesURL + "/pt-b" + projectAQuery,
			httpStatus: http.StatusForbidden, bodyContains: "does not belong to the project", verify: expectTemplate("pt-b", projectB),
		},
		{
			name: "viewer cannot delete", caller: viewer, method: http.MethodDelete, url: templatesURL + "/pt-a" + projectAQuery,
			httpStatus: http.StatusForbidden, verify: expectTemplate("pt-a", projectA),
		},
		{
			name: "non-member cannot delete", caller: nonMember, method: http.MethodDelete, url: templatesURL + "/pt-a" + projectAQuery,
			httpStatus: http.StatusForbidden, bodyContains: "doesn't belong to project", verify: expectTemplate("pt-a", projectA),
		},
	}

	for _, tc := range testcases {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			router, clients, err := test.CreateTestEndpointAndGetClients(*tc.caller.user, nil, nil, nil, tc.caller.objects(), nil, hack.NewTestRouting)
			if err != nil {
				t.Fatalf("failed to create test endpoint: %v", err)
			}

			req := httptest.NewRequest(tc.method, tc.url, strings.NewReader(tc.body))
			res := httptest.NewRecorder()
			router.ServeHTTP(res, req)

			if res.Code != tc.httpStatus {
				t.Fatalf("expected HTTP status %d, got %d: %s", tc.httpStatus, res.Code, res.Body.String())
			}
			if tc.bodyContains != "" && !strings.Contains(res.Body.String(), tc.bodyContains) {
				t.Fatalf("expected the response to contain %q, got: %s", tc.bodyContains, res.Body.String())
			}
			if tc.listed != nil {
				templates := []apiv2.PolicyTemplate{}
				if err := json.Unmarshal(res.Body.Bytes(), &templates); err != nil {
					t.Fatalf("failed to decode the list: %v", err)
				}
				names := []string{}
				for _, template := range templates {
					names = append(names, template.Name)
				}
				slices.Sort(names)
				expected := slices.Clone(tc.listed)
				slices.Sort(expected)
				if !slices.Equal(names, expected) {
					t.Fatalf("expected templates %v, got %v", expected, names)
				}
			}
			if tc.verify != nil {
				tc.verify(t, clients.FakeMasterClient)
			}
		})
	}
}

func getTemplate(t *testing.T, masterClient ctrlruntimeclient.Client, name string) *kubermaticv1.PolicyTemplate {
	t.Helper()
	template := &kubermaticv1.PolicyTemplate{}
	if err := masterClient.Get(context.Background(), types.NamespacedName{Name: name}, template); err != nil {
		t.Fatalf("expected template %s: %v", name, err)
	}
	return template
}

func expectTemplate(name, projectID string) func(t *testing.T, masterClient ctrlruntimeclient.Client) {
	return func(t *testing.T, masterClient ctrlruntimeclient.Client) {
		t.Helper()
		if got := getTemplate(t, masterClient, name).Spec.ProjectID; got != projectID {
			t.Fatalf("expected template %s in project %q, got %q", name, projectID, got)
		}
	}
}

func expectTemplateTitle(name, title string) func(t *testing.T, masterClient ctrlruntimeclient.Client) {
	return func(t *testing.T, masterClient ctrlruntimeclient.Client) {
		t.Helper()
		if got := getTemplate(t, masterClient, name).Spec.Title; got != title {
			t.Fatalf("expected template %s to have title %q, got %q", name, title, got)
		}
	}
}

func expectNoTemplate(name string) func(t *testing.T, masterClient ctrlruntimeclient.Client) {
	return func(t *testing.T, masterClient ctrlruntimeclient.Client) {
		t.Helper()
		err := masterClient.Get(context.Background(), types.NamespacedName{Name: name}, &kubermaticv1.PolicyTemplate{})
		if !apierrors.IsNotFound(err) {
			t.Fatalf("expected no template %s, got err=%v", name, err)
		}
	}
}
