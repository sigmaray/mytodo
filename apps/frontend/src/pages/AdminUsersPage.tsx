import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Edit3, Trash2, UserPlus, X } from "lucide-react";
import type { ReactNode, FormEvent } from "react";
import { useEffect, useState } from "react";
import type { ApplicationApi, ManagedUser } from "../api";
import { authStatusQueryKey } from "../queryKeys";

/** Dialog state selects whether account data is being created or edited.
 * @property mode - Operation represented by the dialog.
 * @property user - Existing account when editing.
 */
type UserDialog = { mode: "create" } | { mode: "edit"; user: ManagedUser };

/** Mutable field values shared by the create and edit forms.
 * @property username - Account login being edited.
 * @property password - New password, or blank when unchanged.
 * @property passwordConfirmation - Repeated password used to catch entry mistakes.
 * @property isAdmin - Whether the account has administrator access.
 */
type UserForm = {
  username: string;
  password: string;
  passwordConfirmation: string;
  isAdmin: boolean;
};

/** API and optional navigation sidebar for user management.
 * @property api - Authenticated account API operations.
 * @property sidebar - Application navigation rendered beside the workspace.
 */
type AdminUsersPageProps = {
  api: ApplicationApi;
  sidebar?: ReactNode;
};

/** Returns empty fields for a new account dialog.
 * @returns Initial form values.
 */
const emptyUserForm = (): UserForm => ({
  username: "",
  password: "",
  passwordConfirmation: "",
  isAdmin: false,
});

/** Provides account creation and editing through focused dialogs.
 * @param props API operations and optional sidebar.
 * @returns User management page.
 */
export const AdminUsersPage = ({ api, sidebar }: AdminUsersPageProps) => {
  const queryClient = useQueryClient();
  const users = useQuery({ queryKey: ["users"], queryFn: api.listUsers });
  const [dialog, setDialog] = useState<UserDialog | null>(null);
  const [form, setForm] = useState<UserForm>(emptyUserForm);
  const [formError, setFormError] = useState("");
  const [deleteError, setDeleteError] = useState("");

  /** Refreshes account data and the current user's capabilities after a mutation.
   * @returns Completion of both query invalidations.
   */
  const refreshUsers = async () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["users"] }),
      queryClient.invalidateQueries({ queryKey: authStatusQueryKey }),
    ]);
  const createUser = useMutation({
    mutationFn: api.createUser,
    onSuccess: async () => {
      await refreshUsers();
      setDialog(null);
    },
    onError: () =>
      setFormError("Could not create user. Usernames must be unique and passwords cannot be empty."),
  });
  const updateUser = useMutation({
    mutationFn: ({
      id,
      patch,
    }: {
      id: string;
      patch: { username?: string; password?: string; isAdmin?: boolean };
    }) => api.updateUser(id, patch),
    onSuccess: async () => {
      await refreshUsers();
      setDialog(null);
    },
    onError: () =>
      setFormError(
        "Could not update user. Usernames must be unique and at least one administrator must remain.",
      ),
  });
  const deleteUser = useMutation({
    mutationFn: api.deleteUser,
    onSuccess: refreshUsers,
    onError: () => setDeleteError("Could not delete user."),
  });
  const adminCount = (users.data ?? []).filter((user) => user.isAdmin).length;

  /** Opens a fresh creation form and clears errors from earlier attempts. */
  const openCreateDialog = () => {
    setForm(emptyUserForm());
    setFormError("");
    setDialog({ mode: "create" });
  };

  /** Opens the edit form populated from the selected account.
   * @param user Account selected for editing.
   */
  const openEditDialog = (user: ManagedUser) => {
    setForm({ username: user.username, password: "", passwordConfirmation: "", isAdmin: user.isAdmin });
    setFormError("");
    setDialog({ mode: "edit", user });
  };

  /** Validates local fields before submitting the selected account operation.
   * @param event Form submission event.
   */
  const submitUserForm = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!dialog) return;
    const username = form.username.trim().toLowerCase();
    if (!username) {
      setFormError("Username is required.");
      return;
    }
    if (dialog.mode === "create" && !form.password) {
      setFormError("Password is required.");
      return;
    }
    if (form.password || form.passwordConfirmation) {
      if (!form.password) {
        setFormError("Enter a password to confirm.");
        return;
      }
      if (form.password !== form.passwordConfirmation) {
        setFormError("Password confirmation does not match.");
        return;
      }
    }
    setFormError("");
    if (dialog.mode === "create") {
      createUser.mutate({ username, password: form.password, isAdmin: form.isAdmin });
      return;
    }
    updateUser.mutate({
      id: dialog.user.id,
      patch: { username, isAdmin: form.isAdmin, ...(form.password ? { password: form.password } : {}) },
    });
  };

  const isSaving = createUser.isPending || updateUser.isPending;
  const dialogTitle = dialog?.mode === "edit" ? `Edit user ${dialog.user.username}` : "Create user";

  useEffect(() => {
    if (!dialog || isSaving) return;
    /** Closes the active account dialog when Escape is pressed anywhere in the page.
     * @param event Keyboard event dispatched by the browser.
     */
    const handleDialogKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setDialog(null);
      }
    };
    window.addEventListener("keydown", handleDialogKeyDown);
    return () => window.removeEventListener("keydown", handleDialogKeyDown);
  }, [dialog, isSaving]);

  return (
    <main className="shell app-layout">
      {sidebar}
      <section className="workspace card shadow-sm settings-panel" aria-label="User management">
        <header className="header">
          <h1>User management</h1>
          <p className="settings-intro">Create and manage workspace accounts.</p>
        </header>
        <section className="settings-group user-management" aria-label="Manage users">
          <div className="admin-users-toolbar">
            <button className="settings-save" type="button" onClick={openCreateDialog}>
              <UserPlus size={16} aria-hidden="true" /> Create user
            </button>
          </div>
          {users.isLoading ? <p className="muted">Loading users…</p> : null}
          {users.isError ? (
            <p className="error" role="alert">
              Unable to load users.
            </p>
          ) : null}
          {deleteError ? (
            <p className="error" role="alert">
              {deleteError}
            </p>
          ) : null}
          {!users.isLoading && !users.isError ? (
            <div className="admin-users-table-wrap">
              <table className="admin-users-table">
                <thead>
                  <tr>
                    <th scope="col">ID</th>
                    <th scope="col">Username</th>
                    <th scope="col">Administrator</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {(users.data ?? []).map((user) => (
                    <tr key={user.id}>
                      <td className="admin-user-id">{user.id}</td>
                      <td>{user.username}</td>
                      <td>
                        <span className={user.isAdmin ? "admin-role-badge is-admin" : "admin-role-badge"}>
                          {user.isAdmin ? "Yes" : "No"}
                        </span>
                      </td>
                      <td>
                        <div className="admin-user-actions">
                          <button
                            type="button"
                            aria-label={`Edit user ${user.username}`}
                            title="Edit user"
                            onClick={() => openEditDialog(user)}
                          >
                            <Edit3 size={16} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="danger"
                            aria-label={`Delete user ${user.username}`}
                            title="Delete user"
                            disabled={deleteUser.isPending || (user.isAdmin && adminCount < 2)}
                            onClick={() => {
                              setDeleteError("");
                              if (window.confirm(`Delete user ${user.username} and all their task data?`))
                                deleteUser.mutate(user.id);
                            }}
                          >
                            <Trash2 size={16} aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </section>
      </section>
      {dialog ? (
        <div
          className="admin-user-dialog-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !isSaving) setDialog(null);
          }}
        >
          <section
            className="admin-user-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-user-dialog-title"
          >
            <header className="admin-user-dialog-header">
              <h2 id="admin-user-dialog-title">{dialogTitle}</h2>
              <button
                type="button"
                aria-label="Close dialog"
                className="admin-dialog-close"
                disabled={isSaving}
                onClick={() => setDialog(null)}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </header>
            <form className="admin-user-form" noValidate onSubmit={submitUserForm}>
              <label>
                Username
                <input
                  required
                  maxLength={64}
                  autoComplete="username"
                  value={form.username}
                  onChange={(event) => setForm((current) => ({ ...current, username: event.target.value }))}
                />
              </label>
              <label>
                {dialog.mode === "create" ? "Password" : "New password"}
                <input
                  type="password"
                  autoComplete="new-password"
                  required={dialog.mode === "create"}
                  placeholder={dialog.mode === "edit" ? "Leave blank to keep current" : undefined}
                  value={form.password}
                  onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))}
                />
              </label>
              <label>
                Confirm password
                <input
                  type="password"
                  autoComplete="new-password"
                  required={dialog.mode === "create"}
                  value={form.passwordConfirmation}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, passwordConfirmation: event.target.value }))
                  }
                />
              </label>
              <label className="settings-checkbox">
                <input
                  type="checkbox"
                  checked={form.isAdmin}
                  onChange={(event) => setForm((current) => ({ ...current, isAdmin: event.target.checked }))}
                />{" "}
                Administrator
              </label>
              {formError ? (
                <p className="error admin-user-form-error" role="alert">
                  {formError}
                </p>
              ) : null}
              <footer className="admin-user-dialog-actions">
                <button
                  className="settings-logout"
                  type="button"
                  disabled={isSaving}
                  onClick={() => setDialog(null)}
                >
                  Cancel
                </button>
                <button className="settings-save" type="submit" disabled={isSaving}>
                  {isSaving ? "Saving…" : dialog.mode === "create" ? "Create user" : "Save changes"}
                </button>
              </footer>
            </form>
          </section>
        </div>
      ) : null}
    </main>
  );
};
