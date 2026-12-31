import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api.js";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card.tsx";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
import { toast } from "sonner";
import type { Id } from "@/convex/_generated/dataModel.js";

const ROLES = ["admin", "operator", "finance", "support", "staff"] as const;

export default function UserAccessTab() {
  const users = useQuery(api.users.listUsers, {});
  const setRole = useMutation(api.users.setRole);

  const handleRoleChange = async (userId: Id<"users">, role: (typeof ROLES)[number]) => {
    try {
      await setRole({ userId, role });
      toast.success("User role updated");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to update user role");
    }
  };

  if (users === undefined) {
    return <Skeleton className="h-64 w-full rounded-xl" />;
  }

  return (
    <Card className="max-w-3xl bg-card border-border">
      <CardHeader>
        <CardTitle className="text-base">User access</CardTitle>
        <CardDescription>Assign domain permissions to signed-in users.</CardDescription>
      </CardHeader>
      <CardContent className="divide-y divide-border">
        {users.map((user) => (
          <div key={user._id} className="flex items-center justify-between gap-4 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{user.name || "Unnamed user"}</p>
              <p className="truncate text-xs text-muted-foreground">{user.email || "No email address"}</p>
            </div>
            <Select
              value={user.role ?? "unassigned"}
              onValueChange={(value) => {
                const role = ROLES.find((candidate) => candidate === value);
                if (role) void handleRoleChange(user._id, role);
              }}
            >
              <SelectTrigger className="w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {user.role === undefined && <SelectItem value="unassigned">Unassigned</SelectItem>}
                {ROLES.map((role) => (
                  <SelectItem key={role} value={role}>
                    {role[0].toUpperCase() + role.slice(1)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ))}
        {users.length === 0 && (
          <p className="py-6 text-sm text-muted-foreground">No users have signed in yet.</p>
        )}
      </CardContent>
    </Card>
  );
}
