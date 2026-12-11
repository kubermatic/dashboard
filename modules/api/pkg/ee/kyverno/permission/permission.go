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

package permission

import (
	"fmt"
	"net/http"

	"k8c.io/dashboard/v2/pkg/provider"
	utilerrors "k8c.io/kubermatic/v2/pkg/util/errors"
)

// Project roles as they appear in provider.UserInfo.Roles.
const (
	ownersRole  = "owners"
	editorsRole = "editors"
	viewersRole = "viewers"
)

// RequireRead returns a 403 error unless the user is an admin or an owner, editor or viewer of the project.
// Project managers and non-members are refused. The action describes what was attempted, for example
// "list policy bindings".
func RequireRead(userInfo *provider.UserInfo, projectID, action string) error {
	if userInfo.IsAdmin || userInfo.Roles.HasAny(ownersRole, editorsRole, viewersRole) {
		return nil
	}

	return forbidden(userInfo, projectID, action, "owner, editor or viewer")
}

// RequireWrite returns a 403 error unless the user is an admin or an owner or editor of the project.
// The action describes what was attempted, for example "create policy bindings".
func RequireWrite(userInfo *provider.UserInfo, projectID, action string) error {
	if userInfo.IsAdmin || userInfo.Roles.HasAny(ownersRole, editorsRole) {
		return nil
	}

	return forbidden(userInfo, projectID, action, "owner or editor")
}

// RequireAdmin returns a 403 error unless the user is an admin.
func RequireAdmin(userInfo *provider.UserInfo, action string) error {
	if userInfo.IsAdmin {
		return nil
	}

	return utilerrors.New(http.StatusForbidden, fmt.Sprintf("forbidden: only admins can %s", action))
}

func forbidden(userInfo *provider.UserInfo, projectID, action, roles string) error {
	return utilerrors.New(http.StatusForbidden, fmt.Sprintf("forbidden: %q needs to be an %s of project %q to %s", userInfo.Email, roles, projectID, action))
}
