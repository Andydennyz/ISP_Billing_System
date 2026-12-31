import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api.js";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card.tsx";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
import { Button } from "@/components/ui/button.tsx";
import { Input } from "@/components/ui/input.tsx";
import { toast } from "sonner";
import type { Id } from "@/convex/_generated/dataModel.js";
import { Link2, Unlink } from "lucide-react";
import { useState } from "react";

const ROLES = ["admin", "operator", "finance", "support", "staff"] as const;

function SubscriberPortalLinkEditor({
  userId,
  onClose,
}: {
  userId: Id<"users">;
  onClose: () => void;
}) {
  const [search, setSearch] = useState("");
  const candidates = useQuery(
    api.users.searchSubscribersForPortalLink,
    search.trim().length >= 2 ? { userId, search } : "skip",
  );
  const setLink = useMutation(api.users.setSubscriberPortalLink);

  const linkSubscriber = async (subscriberId: Id<"subscribers">) => {
    try {
      await setLink({ userId, subscriberId });
      toast.success("Subscriber portal account linked");
      onClose();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Could not link subscriber account",
      );
    }
  };

  const unlinkSubscriber = async () => {
    try {
      await setLink({ userId });
      toast.success("Subscriber portal account unlinked");
      onClose();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Could not unlink subscriber account",
      );
    }
  };

  return (
    <div className="mt-3 rounded-lg border border-border bg-muted/20 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label="Search subscribers to link"
          placeholder="Search subscriber name or exact phone"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="h-8 max-w-md text-sm"
        />
        <Button type="button" variant="ghost" size="sm" onClick={onClose}>
          Done
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void unlinkSubscriber()}
        >
          <Unlink size={14} />
          Unlink
        </Button>
      </div>
      {search.trim().length >= 2 && (
        <div className="mt-2 space-y-1">
          {candidates === undefined ? (
            <p className="px-2 py-2 text-xs text-muted-foreground">
              Searching subscribers…
            </p>
          ) : candidates.length === 0 ? (
            <p className="px-2 py-2 text-xs text-muted-foreground">
              No available subscriber matches. Already-linked accounts are
              excluded.
            </p>
          ) : (
            candidates.map((subscriber) => (
              <button
                key={subscriber._id}
                type="button"
                onClick={() => void linkSubscriber(subscriber._id)}
                className="flex w-full items-center justify-between gap-3 rounded-md px-2 py-2 text-left text-sm hover:bg-accent"
              >
                <span className="truncate font-medium">{subscriber.name}</span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {subscriber.phone}
                  {subscriber.email ? ` · ${subscriber.email}` : ""}
                </span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

export default function UserAccessTab() {
  const users = useQuery(api.users.listUsers, {});
  const setRole = useMutation(api.users.setRole);
  const [linkingUserId, setLinkingUserId] = useState<Id<"users"> | null>(null);

  const handleRoleChange = async (
    userId: Id<"users">,
    role: (typeof ROLES)[number],
  ) => {
    try {
      await setRole({ userId, role });
      toast.success("User role updated");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to update user role",
      );
    }
  };

  if (users === undefined) {
    return <Skeleton className="h-64 w-full rounded-xl" />;
  }

  return (
    <Card className="max-w-3xl bg-card border-border">
      <CardHeader>
        <CardTitle className="text-base">User access</CardTitle>
        <CardDescription>
          Assign domain permissions to signed-in users.
        </CardDescription>
      </CardHeader>
      <CardContent className="divide-y divide-border">
        {users.map((user) => (
          <div key={user._id} className="py-3">
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">
                  {user.name || "Unnamed user"}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {user.email || "No email address"}
                </p>
                <p className="mt-1 truncate text-xs text-muted-foreground">
                  {user.linkedSubscriber
                    ? `Portal account: ${user.linkedSubscriber.name} · ${user.linkedSubscriber.phone}`
                    : "No subscriber portal account linked"}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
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
                    {user.role === undefined && (
                      <SelectItem value="unassigned">Unassigned</SelectItem>
                    )}
                    {ROLES.map((role) => (
                      <SelectItem key={role} value={role}>
                        {role[0].toUpperCase() + role.slice(1)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setLinkingUserId((current) =>
                      current === user._id ? null : user._id,
                    )
                  }
                >
                  <Link2 size={14} />
                  {user.linkedSubscriber ? "Manage link" : "Link subscriber"}
                </Button>
              </div>
            </div>
            {linkingUserId === user._id && (
              <SubscriberPortalLinkEditor
                userId={user._id}
                onClose={() => setLinkingUserId(null)}
              />
            )}
          </div>
        ))}
        {users.length === 0 && (
          <p className="py-6 text-sm text-muted-foreground">
            No users have signed in yet.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
