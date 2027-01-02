"use client";

import { useState } from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Lock, LogOut, Key, Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/utils/supabase/client";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { passwordStrengthSchema, PASSWORD_REQUIREMENTS } from "@/lib/validations/password";

interface SecurityCardProps {
  email: string;
}

const passwordSchema = z
  .object({
    currentPassword: z.string().min(1, "Current password is required"),
    newPassword: passwordStrengthSchema,
    confirmPassword: z.string().min(1, "Confirm new password is required"),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "New passwords do not match",
    path: ["confirmPassword"],
  })
  .refine((data) => data.newPassword !== data.currentPassword, {
    message: "New password must be different from your current password",
    path: ["newPassword"],
  });

type PasswordFormValues = z.infer<typeof passwordSchema>;

export default function SecurityCard({ email }: SecurityCardProps) {
  const router = useRouter();
  const supabase = createClient();

  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [showPasswords, setShowPasswords] = useState({
    current: false,
    new: false,
    confirm: false,
  });

  const {
    register,
    handleSubmit,
    formState: { errors },
    reset,
    setError,
  } = useForm<PasswordFormValues>({
    resolver: zodResolver(passwordSchema),
    defaultValues: {
      currentPassword: "",
      newPassword: "",
      confirmPassword: "",
    },
  });

  const onSubmit = async (data: PasswordFormValues) => {
    setLoading(true);

    try {
      // updateUser() will happily overwrite the password for whoever holds the
      // session, so the current password has to be proven first. Re-authenticating
      // is the only way to check it — there is no server-side "verify then update".
      const { error: reauthError } = await supabase.auth.signInWithPassword({
        email,
        password: data.currentPassword,
      });

      if (reauthError) {
        setError("currentPassword", {
          message: "Current password is incorrect",
        });
        return;
      }

      const { error } = await supabase.auth.updateUser({
        password: data.newPassword,
      });

      if (error) throw error;

      toast.success("Password updated successfully!");
      setShowPasswordForm(false);
      reset();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to update password",
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSignOut = async () => {
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;

      router.push("/login");
      router.refresh();
    } catch (error: any) {
      toast.error("Failed to sign out");
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2 mt-4">
          <Lock className="h-5 w-5 text-destructive" />
          <h2 className="text-xl font-semibold">Security</h2>
        </div>
        <p className="text-sm text-muted-foreground">
          Manage your password and account security
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Change Password Section */}
        {!showPasswordForm ? (
          <Button
            variant="outline"
            className="w-full justify-start"
            onClick={() => setShowPasswordForm(true)}
          >
            <Key className="mr-2 h-4 w-4" />
            Change Password
          </Button>
        ) : (
          <form
            onSubmit={handleSubmit(onSubmit)}
            className="space-y-4 rounded-lg border border-border p-4"
          >
            <h3 className="font-semibold text-foreground">Change Password</h3>

            {/* Current Password */}
            <div className="space-y-2">
              <Label
                htmlFor="current-password"
                className={errors.currentPassword ? "text-destructive" : ""}
              >
                Current Password
              </Label>
              <div className="relative">
                <Input
                  id="current-password"
                  type={showPasswords.current ? "text" : "password"}
                  {...register("currentPassword")}
                  className={
                    errors.currentPassword
                      ? "border-destructive relative z-50 pointer-events-auto bg-card"
                      : "relative z-50 pointer-events-auto bg-card"
                  }
                />
                <button
                  type="button"
                  onClick={() =>
                    setShowPasswords({
                      ...showPasswords,
                      current: !showPasswords.current,
                    })
                  }
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showPasswords.current ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
              {errors.currentPassword && (
                <p className="text-xs text-destructive">
                  {errors.currentPassword.message}
                </p>
              )}
            </div>

            {/* New Password */}
            <div className="space-y-2">
              <Label
                htmlFor="new-password"
                className={errors.newPassword ? "text-destructive" : ""}
              >
                New Password
              </Label>
              <div className="relative">
                <Input
                  id="new-password"
                  type={showPasswords.new ? "text" : "password"}
                  {...register("newPassword")}
                  className={
                    errors.newPassword
                      ? "border-destructive relative z-50 pointer-events-auto bg-card"
                      : "relative z-50 pointer-events-auto bg-card"
                  }
                />
                <button
                  type="button"
                  onClick={() =>
                    setShowPasswords({
                      ...showPasswords,
                      new: !showPasswords.new,
                    })
                  }
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showPasswords.new ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
              {errors.newPassword ? (
                <p className="text-xs text-destructive">
                  {errors.newPassword.message}
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  {PASSWORD_REQUIREMENTS.map((r) => r.label).join(", ")}
                </p>
              )}
            </div>

            {/* Confirm Password */}
            <div className="space-y-2">
              <Label
                htmlFor="confirm-password"
                className={errors.confirmPassword ? "text-destructive" : ""}
              >
                Confirm New Password
              </Label>
              <div className="relative">
                <Input
                  id="confirm-password"
                  type={showPasswords.confirm ? "text" : "password"}
                  {...register("confirmPassword")}
                  className={
                    errors.confirmPassword
                      ? "border-destructive relative z-50 pointer-events-auto bg-card"
                      : "relative z-50 pointer-events-auto bg-card"
                  }
                />
                <button
                  type="button"
                  onClick={() =>
                    setShowPasswords({
                      ...showPasswords,
                      confirm: !showPasswords.confirm,
                    })
                  }
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showPasswords.confirm ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
              {errors.confirmPassword && (
                <p className="text-xs text-destructive">
                  {errors.confirmPassword.message}
                </p>
              )}
            </div>

            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setShowPasswordForm(false);
                  reset();
                }}
                className="flex-1"
              >
                Cancel
              </Button>
              <Button type="submit" disabled={loading} className="flex-1">
                {loading ? "Updating..." : "Update Password"}
              </Button>
            </div>
          </form>
        )}

        {/* Sign Out */}
        <Button
          variant="outline"
          className="w-full justify-start border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
          onClick={handleSignOut}
        >
          <LogOut className="mr-2 h-4 w-4" />
          Sign Out
        </Button>

        {/* Account Info */}
        <div className="rounded-lg bg-muted p-4 text-sm">
          <p className="font-medium text-foreground">Account Email</p>
          <p className="mt-1 text-muted-foreground">{email}</p>
          <p className="mt-2 text-xs text-muted-foreground">
            For security reasons, you cannot change your email address. Contact
            support if needed.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
