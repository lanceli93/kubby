"use client";

import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { Plus, Trash2, KeyRound, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LiquidPage, LiquidSection } from "@/liquid/shell/liquid-page";
import { ConfirmDialog, Field, useSettingsToast } from "@/liquid/settings/kit";
import { useTranslations } from "next-intl";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";

interface UserInfo {
  id: string;
  username: string;
  displayName?: string;
  isAdmin: boolean;
  createdAt: string;
}

function formatDate(raw: string): string {
  const d = new Date(raw.replace(" ", "T") + "Z");
  if (isNaN(d.getTime())) return raw;
  return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

export default function UsersPage() {
  const t = useTranslations("dashboard");
  const tCommon = useTranslations("common");
  const { data: session } = useSession();
  const queryClient = useQueryClient();
  const router = useRouter();

  const { data: users = [] } = useQuery<UserInfo[]>({
    queryKey: ["users"],
    queryFn: () => fetch("/api/users").then((r) => r.json()),
  });

  const adminCount = users.filter((u) => u.isAdmin).length;
  const currentUserId = session?.user?.id;

  const toast = useSettingsToast();
  const setToast = (v: { text: string; success: boolean }) => toast.show(v.text, v.success);

  // Add User dialog
  const [addOpen, setAddOpen] = useState(false);
  // Dashboard "Add User" quick action links here with ?add=1.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("add") === "1") {
      setAddOpen(true);
      router.replace("/dashboard/users");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [newUsername, setNewUsername] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newDisplayName, setNewDisplayName] = useState("");
  const [newIsAdmin, setNewIsAdmin] = useState(false);

  const resetAddForm = () => {
    setNewUsername("");
    setNewPassword("");
    setNewDisplayName("");
    setNewIsAdmin(false);
  };

  const createUser = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: newUsername,
          password: newPassword,
          displayName: newDisplayName || undefined,
          isAdmin: newIsAdmin,
        }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to create user");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
      setAddOpen(false);
      resetAddForm();
      setToast({ text: t("userCreated"), success: true });
    },
    onError: (err: Error) => {
      setToast({ text: err.message, success: false });
    },
  });

  // Delete User dialog
  const [deleteTarget, setDeleteTarget] = useState<UserInfo | null>(null);

  const deleteUser = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/users/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to delete user");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
      setDeleteTarget(null);
      setToast({ text: t("userDeleted"), success: true });
    },
    onError: (err: Error) => {
      setToast({ text: err.message, success: false });
    },
  });

  // Edit User dialog (display name, username, admin toggle)
  const [editTarget, setEditTarget] = useState<UserInfo | null>(null);
  const [editDisplayName, setEditDisplayName] = useState("");
  const [editUsername, setEditUsername] = useState("");
  const [editIsAdmin, setEditIsAdmin] = useState(false);

  const openEditDialog = (user: UserInfo) => {
    setEditTarget(user);
    setEditDisplayName(user.displayName || "");
    setEditUsername(user.username);
    setEditIsAdmin(user.isAdmin);
  };

  const editUser = useMutation({
    mutationFn: async () => {
      if (!editTarget) return;
      const isSelf = editTarget.id === currentUserId;
      const body: Record<string, unknown> = {
        displayName: editDisplayName || null,
        username: editUsername,
      };
      // Never send isAdmin for your own account — the toggle is disabled for
      // self in the UI and the server rejects it anyway (can't lock yourself out).
      if (!isSelf) body.isAdmin = editIsAdmin;
      const res = await fetch(`/api/users/${editTarget.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to update user");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
      setEditTarget(null);
      setToast({ text: t("userUpdated"), success: true });
    },
    onError: (err: Error) => {
      setToast({ text: err.message, success: false });
    },
  });

  // Reset Password dialog
  const [resetTarget, setResetTarget] = useState<UserInfo | null>(null);
  const [resetPw, setResetPw] = useState("");

  const resetPassword = useMutation({
    mutationFn: async ({ id, password }: { id: string; password: string }) => {
      const res = await fetch(`/api/users/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to reset password");
      }
      return res.json();
    },
    onSuccess: () => {
      setResetTarget(null);
      setResetPw("");
      setToast({ text: t("passwordResetSuccess"), success: true });
    },
    onError: (err: Error) => {
      setToast({ text: err.message, success: false });
    },
  });

  const editTargetIsSelf = editTarget?.id === currentUserId;
  const editTargetIsLastAdmin = !!editTarget?.isAdmin && adminCount <= 1;
  const canChangeEditTargetRole = !editTargetIsSelf && !editTargetIsLastAdmin;

  return (
    <LiquidPage
      title={t("users")}
      width="wide"
      actions={
        <Button onClick={() => setAddOpen(true)}>
          <Plus />
          {t("addUser")}
        </Button>
      }
    >
      {users.length > 0 && (
        <LiquidSection className="!gap-0 !py-2">
          <div className="flex flex-col divide-y divide-[var(--lq-hair)]">
            {users.map((user) => {
              const isSelf = user.id === currentUserId;
              const isLastAdmin = user.isAdmin && adminCount <= 1;
              const canDelete = !isSelf && !isLastAdmin;
              const deleteDisabledReason = isSelf ? t("cannotDeleteSelf") : isLastAdmin ? t("cannotDeleteLastAdmin") : null;
              const label = user.displayName || user.username;
              return (
                <div
                  key={user.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => openEditDialog(user)}
                  onKeyDown={(e) => {
                    if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) openEditDialog(user);
                  }}
                  className="-mx-2 flex cursor-pointer items-center gap-3 rounded-[0.9rem] px-2 py-3 outline-none transition-colors hover:bg-white/[0.04] focus-visible:bg-white/[0.06]"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/[0.09] text-[0.95rem] font-semibold uppercase">
                    {label.slice(0, 1)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[0.95rem] font-medium">
                      {label}
                      {isSelf && <span className="ml-2 text-[0.8rem] font-normal text-[var(--lq-text-3)]">({t("you")})</span>}
                    </p>
                    {user.displayName && user.displayName !== user.username && (
                      <p className="truncate text-[0.82rem] text-[var(--lq-text-2)]">{user.username}</p>
                    )}
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-[0.78rem] ${
                      user.isAdmin ? "bg-white/[0.14] font-medium text-white" : "bg-white/[0.06] text-[var(--lq-text-2)]"
                    }`}
                  >
                    {user.isAdmin ? t("admin") : t("userRole")}
                  </span>
                  <span className="hidden w-28 shrink-0 text-right text-[0.82rem] text-[var(--lq-text-3)] md:block">
                    {formatDate(user.createdAt)}
                  </span>
                  <div className="flex shrink-0 items-center" onClick={(e) => e.stopPropagation()}>
                    <Button variant="ghost" size="icon" aria-label={t("edit")} title={t("edit")} onClick={() => openEditDialog(user)}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={t("resetPassword")}
                      title={t("resetPassword")}
                      onClick={() => { setResetTarget(user); setResetPw(""); }}
                    >
                      <KeyRound className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={t("deleteUser")}
                      title={deleteDisabledReason ?? t("deleteUser")}
                      disabled={!canDelete}
                      onClick={() => setDeleteTarget(user)}
                      className="hover:!bg-destructive/15 hover:!text-red-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </LiquidSection>
      )}

      {users.length === 0 && <p className="py-16 text-center text-[var(--lq-text-2)]">{t("noUsers")}</p>}

      {/* Add user */}
      <Dialog open={addOpen} onOpenChange={(v) => { setAddOpen(v); if (!v) resetAddForm(); }}>
        <DialogContent className="sm:max-w-[27rem]">
          <DialogHeader>
            <DialogTitle>{t("addUserTitle")}</DialogTitle>
          </DialogHeader>
          <form onSubmit={(e) => { e.preventDefault(); createUser.mutate(); }} className="flex flex-col gap-4">
            <Field label={t("username")}>
              <Input type="text" value={newUsername} onChange={(e) => setNewUsername(e.target.value)} className="h-10" required autoFocus autoComplete="off" />
            </Field>
            <Field label={t("password")}>
              <Input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="h-10" required autoComplete="new-password" />
            </Field>
            <Field label={t("displayName")}>
              <Input type="text" value={newDisplayName} onChange={(e) => setNewDisplayName(e.target.value)} className="h-10" />
            </Field>
            <label className="flex cursor-pointer items-center gap-2.5">
              <input type="checkbox" checked={newIsAdmin} onChange={(e) => setNewIsAdmin(e.target.checked)} className="h-4 w-4 rounded accent-primary" />
              <span className="text-[0.9rem] text-[var(--lq-text-2)]">{t("makeAdmin")}</span>
            </label>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setAddOpen(false)}>
                {tCommon("cancel")}
              </Button>
              <Button type="submit" disabled={createUser.isPending}>
                {createUser.isPending ? tCommon("loading") : tCommon("confirm")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit user */}
      <Dialog open={!!editTarget} onOpenChange={(v) => { if (!v) setEditTarget(null); }}>
        <DialogContent className="sm:max-w-[27rem]">
          <DialogHeader>
            <DialogTitle>{t("editUserTitle")}</DialogTitle>
          </DialogHeader>
          <form onSubmit={(e) => { e.preventDefault(); editUser.mutate(); }} className="flex flex-col gap-4">
            <Field label={t("displayName")}>
              <Input type="text" value={editDisplayName} onChange={(e) => setEditDisplayName(e.target.value)} className="h-10" autoFocus />
            </Field>
            <Field label={t("username")}>
              <Input type="text" value={editUsername} onChange={(e) => setEditUsername(e.target.value)} className="h-10" required />
            </Field>
            <div className="flex flex-col gap-1">
              <label className={`flex items-center gap-2.5 ${canChangeEditTargetRole ? "cursor-pointer" : "cursor-default"}`}>
                <input
                  type="checkbox"
                  checked={editIsAdmin}
                  disabled={!canChangeEditTargetRole}
                  onChange={(e) => setEditIsAdmin(e.target.checked)}
                  className="h-4 w-4 rounded accent-primary disabled:opacity-50"
                />
                <span className={`text-[0.9rem] ${canChangeEditTargetRole ? "text-[var(--lq-text-2)]" : "text-[var(--lq-text-3)]"}`}>{t("makeAdmin")}</span>
              </label>
              {!canChangeEditTargetRole && (
                <p className="text-[0.8rem] text-[var(--lq-text-3)]">
                  {editTargetIsSelf ? t("cannotChangeOwnRole") : t("cannotDeleteLastAdmin")}
                </p>
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setEditTarget(null)}>
                {tCommon("cancel")}
              </Button>
              <Button type="submit" disabled={editUser.isPending}>
                {editUser.isPending ? tCommon("loading") : tCommon("save")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(v) => { if (!v) setDeleteTarget(null); }}
        title={t("deleteUser")}
        desc={t("deleteUserConfirm", { name: deleteTarget?.displayName || deleteTarget?.username || "" })}
        onConfirm={() => deleteTarget && deleteUser.mutate(deleteTarget.id)}
        confirmLabel={deleteUser.isPending ? tCommon("loading") : tCommon("confirm")}
        confirmDisabled={deleteUser.isPending}
        destructive
      />

      {/* Reset password */}
      <Dialog open={!!resetTarget} onOpenChange={(v) => { if (!v) { setResetTarget(null); setResetPw(""); } }}>
        <DialogContent className="sm:max-w-[25rem]">
          <DialogHeader>
            <DialogTitle>{t("resetPassword")}</DialogTitle>
            <DialogDescription>{resetTarget?.displayName || resetTarget?.username}</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (resetTarget) resetPassword.mutate({ id: resetTarget.id, password: resetPw });
            }}
            className="flex flex-col gap-4"
          >
            <Field label={t("newPassword")}>
              <Input type="password" value={resetPw} onChange={(e) => setResetPw(e.target.value)} className="h-10" required autoFocus autoComplete="new-password" />
            </Field>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => { setResetTarget(null); setResetPw(""); }}>
                {tCommon("cancel")}
              </Button>
              <Button type="submit" disabled={resetPassword.isPending}>
                {resetPassword.isPending ? tCommon("loading") : tCommon("confirm")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {toast.node}
    </LiquidPage>
  );
}
