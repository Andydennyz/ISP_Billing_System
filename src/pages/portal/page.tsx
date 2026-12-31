import { useState } from "react";
import {
  Authenticated,
  AuthLoading,
  Unauthenticated,
  useAction,
  useMutation,
  useQuery,
} from "convex/react";
import { api } from "@/convex/_generated/api.js";
import type { Id } from "@/convex/_generated/dataModel.js";
import { useAuth } from "@/hooks/use-auth.ts";
import { Link } from "react-router-dom";
import { SignInButton } from "@/components/ui/signin.tsx";
import { Button } from "@/components/ui/button.tsx";
import { Badge } from "@/components/ui/badge.tsx";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card.tsx";
import { Input } from "@/components/ui/input.tsx";
import { Textarea } from "@/components/ui/textarea.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/components/ui/avatar.tsx";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog.tsx";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select.tsx";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs.tsx";
import {
  Activity,
  CheckCircle2,
  CircleHelp,
  CreditCard,
  FileText,
  LogOut,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  TicketCheck,
  Wifi,
  WifiOff,
} from "lucide-react";
import { toast } from "sonner";

const money = (amount: number) =>
  amount.toLocaleString("en-KE", {
    style: "currency",
    currency: "KES",
    maximumFractionDigits: 2,
  });

function formatDate(value?: string) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function formatBytes(bytes: number) {
  if (bytes >= 1_000_000_000) return `${(bytes / 1_000_000_000).toFixed(2)} GB`;
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
  if (bytes >= 1_000) return `${(bytes / 1_000).toFixed(0)} KB`;
  return `${bytes} B`;
}

function formatDuration(seconds?: number) {
  if (seconds === undefined) return "—";
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m`;
  return `${seconds}s`;
}

function StatusBadge({ value }: { value: string }) {
  const className =
    value === "active" ||
    value === "paid" ||
    value === "completed" ||
    value === "resolved"
      ? "border-green-500/30 bg-green-500/10 text-green-500"
      : value === "overdue" || value === "suspended" || value === "failed"
        ? "border-red-500/30 bg-red-500/10 text-red-400"
        : value === "in_progress" ||
            value === "pending" ||
            value === "initiated"
          ? "border-yellow-500/30 bg-yellow-500/10 text-yellow-500"
          : "";
  const label = value.replaceAll("_", " ");
  return (
    <Badge variant="outline" className={`capitalize ${className}`}>
      {label}
    </Badge>
  );
}

function PortalHeader() {
  const { user, removeUser } = useAuth();
  const profile = user?.profile;
  const displayName =
    typeof profile?.name === "string"
      ? profile.name
      : typeof profile?.email === "string"
        ? profile.email
        : "My account";
  const picture =
    typeof profile?.picture === "string" ? profile.picture : undefined;

  const signOut = async () => {
    try {
      await removeUser();
    } catch (error) {
      toast.error("Could not sign out", {
        description: error instanceof Error ? error.message : undefined,
      });
    }
  };

  return (
    <header className="border-b border-border bg-card/70">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 md:px-6">
        <Link
          to="/portal"
          className="flex items-center gap-2.5 text-foreground"
        >
          <span className="flex size-9 items-center justify-center rounded-xl border border-primary/30 bg-primary/10 text-primary">
            <Wifi size={18} />
          </span>
          <span>
            <span className="block text-sm font-bold">Subscriber Portal</span>
            <span className="block text-[10px] uppercase tracking-widest text-muted-foreground">
              ISP account
            </span>
          </span>
        </Link>
        <Authenticated>
          <div className="flex items-center gap-3">
            <Avatar className="size-8 border border-border">
              {picture && (
                <AvatarImage
                  src={picture}
                  alt={`${displayName}'s profile picture`}
                />
              )}
              <AvatarFallback>
                {displayName.trim().charAt(0).toUpperCase() || "U"}
              </AvatarFallback>
            </Avatar>
            <span className="hidden max-w-48 truncate text-sm sm:block">
              {displayName}
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void signOut()}
              aria-label="Sign out"
            >
              <LogOut size={15} />
              <span className="hidden sm:inline">Sign out</span>
            </Button>
          </div>
        </Authenticated>
      </div>
    </header>
  );
}

function SignInPrompt() {
  return (
    <div className="mx-auto flex min-h-[70vh] max-w-xl flex-col items-center justify-center px-5 text-center">
      <div className="mb-5 flex size-16 items-center justify-center rounded-2xl border border-primary/20 bg-primary/10 text-primary">
        <Wifi size={28} />
      </div>
      <h1 className="text-2xl font-bold">Sign in to your subscriber account</h1>
      <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">
        View your internet plan, invoices, payment history, support tickets, and
        recent usage.
      </p>
      <SignInButton
        returnTo="/portal"
        className="mt-6"
        signInText="Sign in to continue"
      />
    </div>
  );
}

function NotLinkedPrompt() {
  return (
    <Card className="mx-auto mt-16 max-w-xl border-dashed">
      <CardHeader className="items-center text-center">
        <div className="mb-2 flex size-12 items-center justify-center rounded-xl bg-muted text-muted-foreground">
          <CircleHelp size={24} />
        </div>
        <CardTitle>Subscriber account not linked</CardTitle>
        <CardDescription className="max-w-md leading-6">
          This sign-in is not connected to a subscriber record yet. Please
          contact your ISP and ask an administrator to link your account. For
          your security, subscriber records are never matched automatically by
          email or phone number.
        </CardDescription>
      </CardHeader>
    </Card>
  );
}

function LoadingDashboard() {
  return (
    <div className="mx-auto max-w-7xl space-y-5 px-4 py-8 md:px-6">
      <Skeleton className="h-10 w-64" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-28 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-80 rounded-xl" />
    </div>
  );
}

function ContactDialog({
  open,
  onOpenChange,
  subscriber,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  subscriber: { phone: string; email?: string; address?: string };
}) {
  const [phone, setPhone] = useState(subscriber.phone);
  const [email, setEmail] = useState(subscriber.email ?? "");
  const [address, setAddress] = useState(subscriber.address ?? "");
  const [saving, setSaving] = useState(false);
  const update = useMutation(api.portal.updateContactDetails);

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    try {
      await update({ phone, email, address });
      toast.success("Contact details updated");
      onOpenChange(false);
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Could not update contact details",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Update contact details</DialogTitle>
          <DialogDescription>
            These details are used by your ISP to contact you and to send M-Pesa
            payment prompts.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-4">
          <label className="block space-y-1.5 text-sm">
            <span>Phone number</span>
            <Input
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              required
            />
          </label>
          <label className="block space-y-1.5 text-sm">
            <span>Email address</span>
            <Input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
            />
          </label>
          <label className="block space-y-1.5 text-sm">
            <span>Service address</span>
            <Input
              value={address}
              onChange={(event) => setAddress(event.target.value)}
            />
          </label>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : "Save details"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function TicketDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<
    "connectivity" | "billing" | "hardware" | "other"
  >("connectivity");
  const [saving, setSaving] = useState(false);
  const createTicket = useMutation(api.portal.createTicket);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    try {
      await createTicket({ title, description, category });
      toast.success("Support ticket opened");
      setTitle("");
      setDescription("");
      onOpenChange(false);
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Could not open support ticket",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Open a support ticket</DialogTitle>
          <DialogDescription>
            Tell our support team what you need help with. You can track
            progress here.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <label className="block space-y-1.5 text-sm">
            <span>Subject</span>
            <Input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={120}
              required
            />
          </label>
          <label className="block space-y-1.5 text-sm">
            <span>Category</span>
            <Select
              value={category}
              onValueChange={(value) => setCategory(value as typeof category)}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="connectivity">Connectivity</SelectItem>
                <SelectItem value="billing">Billing</SelectItem>
                <SelectItem value="hardware">Hardware</SelectItem>
                <SelectItem value="other">Other</SelectItem>
              </SelectContent>
            </Select>
          </label>
          <label className="block space-y-1.5 text-sm">
            <span>Details</span>
            <Textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={2000}
              rows={5}
              required
            />
          </label>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Submitting…" : "Submit ticket"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function PortalDashboard() {
  const dashboard = useQuery(api.portal.getDashboard, {});
  const startPayment = useAction(api.payments.startMpesaPayment);
  const refreshPayment = useAction(api.payments.refreshMpesaPayment);
  const [contactOpen, setContactOpen] = useState(false);
  const [ticketOpen, setTicketOpen] = useState(false);
  const [workingPaymentId, setWorkingPaymentId] = useState<
    Id<"invoices"> | Id<"mpesa_payment_requests"> | null
  >(null);

  if (dashboard === undefined) return <LoadingDashboard />;
  if (dashboard === null) return <NotLinkedPrompt />;

  const { subscriber, package: plan } = dashboard;
  const payInvoice = async (invoiceId: Id<"invoices">) => {
    setWorkingPaymentId(invoiceId);
    try {
      await startPayment({ invoiceId });
      toast.success("M-Pesa prompt sent", {
        description: `Check ${subscriber.phone} and enter your M-Pesa PIN to complete payment.`,
      });
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Could not start M-Pesa payment",
      );
    } finally {
      setWorkingPaymentId(null);
    }
  };

  const checkPayment = async (
    paymentRequestId: Id<"mpesa_payment_requests">,
  ) => {
    setWorkingPaymentId(paymentRequestId);
    try {
      const result = await refreshPayment({ paymentRequestId });
      toast.success(
        result.status === "completed"
          ? "Payment confirmed"
          : result.status === "failed"
            ? "Payment was not completed"
            : "Payment is still processing",
      );
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Could not check payment status",
      );
    } finally {
      setWorkingPaymentId(null);
    }
  };

  const activeRequestForInvoice = (invoiceId: Id<"invoices">) =>
    dashboard.paymentRequests.find(
      (request) =>
        request.invoiceId === invoiceId &&
        (request.status === "initiated" || request.status === "pending"),
    );

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-7 md:px-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm text-muted-foreground">Welcome back</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">
            {subscriber.name}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage your internet service, invoices, and support requests.
          </p>
        </div>
        <Button variant="outline" onClick={() => setContactOpen(true)}>
          <Pencil size={15} />
          Update contact details
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <SummaryCard
          label="Service status"
          value={subscriber.status}
          icon={
            subscriber.status === "active" ? <CheckCircle2 /> : <CircleHelp />
          }
          detail={
            subscriber.isOnline
              ? "Currently online"
              : `Last seen ${formatDate(subscriber.lastSeen)}`
          }
        />
        <SummaryCard
          label="Current plan"
          value={plan?.name ?? "No plan assigned"}
          icon={<Wifi />}
          detail={
            plan
              ? `${plan.downloadSpeed} Mbps down · ${plan.uploadSpeed} Mbps up`
              : subscriber.connectionType
          }
        />
        <SummaryCard
          label="Monthly fee"
          value={money(subscriber.monthlyFee)}
          icon={<CreditCard />}
          detail={subscriber.connectionType.toUpperCase()}
        />
        <SummaryCard
          label="Account balance"
          value={money(subscriber.balance)}
          icon={<FileText />}
          detail="As recorded by your ISP"
        />
      </div>

      {!dashboard.paymentsEnabled && (
        <div className="rounded-lg border border-yellow-500/30 bg-yellow-500/5 px-4 py-3 text-sm text-muted-foreground">
          Online M-Pesa payments are not configured yet. Please use your usual
          payment method or contact billing support.
        </div>
      )}

      <Tabs defaultValue="overview" className="space-y-4">
        <TabsList className="grid h-auto w-full grid-cols-2 gap-1 sm:grid-cols-4">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="billing">Billing</TabsTrigger>
          <TabsTrigger value="support">Support</TabsTrigger>
          <TabsTrigger value="usage">Usage</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                {subscriber.isOnline ? (
                  <Wifi className="size-4 text-green-500" />
                ) : (
                  <WifiOff className="size-4 text-muted-foreground" />
                )}
                Service details
              </CardTitle>
              <CardDescription>
                Your current connection and contact details
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
              <Detail
                label="Connection"
                value={subscriber.connectionType.toUpperCase()}
              />
              <Detail
                label="Service address"
                value={subscriber.address || "Not provided"}
              />
              <Detail label="Phone" value={subscriber.phone} />
              <Detail
                label="Email"
                value={subscriber.email || "Not provided"}
              />
              <Detail label="Plan" value={plan?.name ?? "Not assigned"} />
              <Detail
                label="Speed"
                value={
                  plan ? `${plan.downloadSpeed}/${plan.uploadSpeed} Mbps` : "—"
                }
              />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <FileText className="size-4 text-primary" />
                Recent invoices
              </CardTitle>
              <CardDescription>Latest billing activity</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {dashboard.invoices.slice(0, 4).length === 0 ? (
                <EmptyMessage>No invoices yet.</EmptyMessage>
              ) : (
                dashboard.invoices.slice(0, 4).map((invoice) => (
                  <div
                    key={invoice._id}
                    className="flex items-center justify-between gap-3 border-b border-border pb-3 last:border-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {invoice.invoiceNumber}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {invoice.description}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-sm font-semibold">
                        {money(invoice.amount)}
                      </p>
                      <StatusBadge value={invoice.status} />
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <MapPin className="size-4 text-primary" />
                Need help?
              </CardTitle>
              <CardDescription>
                Open a support ticket and follow its progress in the portal.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">
                {
                  dashboard.tickets.filter(
                    (ticket) =>
                      ticket.status === "open" ||
                      ticket.status === "in_progress",
                  ).length
                }{" "}
                active support request(s)
              </p>
              <Button onClick={() => setTicketOpen(true)}>
                <Plus size={15} />
                Open a ticket
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="billing" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Invoices</CardTitle>
              <CardDescription>
                Payable invoices can be paid through M-Pesa when online payments
                are enabled.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {dashboard.invoices.length === 0 ? (
                <EmptyMessage>No invoices to show.</EmptyMessage>
              ) : (
                <div className="space-y-3">
                  {dashboard.invoices.map((invoice) => {
                    const activeRequest = activeRequestForInvoice(invoice._id);
                    const canPay =
                      invoice.status === "pending" ||
                      invoice.status === "overdue";
                    return (
                      <div
                        key={invoice._id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-medium">
                              {invoice.invoiceNumber}
                            </p>
                            <StatusBadge value={invoice.status} />
                          </div>
                          <p className="mt-1 truncate text-sm text-muted-foreground">
                            {invoice.description}
                          </p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            Due {formatDate(invoice.dueDate)}
                            {invoice.paidDate
                              ? ` · Paid ${formatDate(invoice.paidDate)}`
                              : ""}
                          </p>
                        </div>
                        <div className="flex items-center gap-3">
                          <p className="font-semibold">
                            {money(invoice.amount)}
                          </p>
                          {activeRequest ? (
                            activeRequest.canRefresh ? (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={workingPaymentId !== null}
                                onClick={() =>
                                  void checkPayment(activeRequest._id)
                                }
                              >
                                <RefreshCw size={14} />
                                Check status
                              </Button>
                            ) : (
                              <span className="max-w-44 text-right text-xs text-muted-foreground">
                                Request pending; contact support before retrying
                              </span>
                            )
                          ) : canPay && dashboard.paymentsEnabled ? (
                            <Button
                              size="sm"
                              disabled={workingPaymentId !== null}
                              onClick={() => void payInvoice(invoice._id)}
                            >
                              <CreditCard size={14} />
                              {workingPaymentId === invoice._id
                                ? "Starting…"
                                : "Pay with M-Pesa"}
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Payment history</CardTitle>
              <CardDescription>Latest 25 account transactions</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {dashboard.transactions.length === 0 ? (
                <EmptyMessage>No payment history yet.</EmptyMessage>
              ) : (
                dashboard.transactions.map((transaction) => (
                  <div
                    key={transaction._id}
                    className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3 last:border-0 last:pb-0"
                  >
                    <div>
                      <p className="text-sm font-medium capitalize">
                        {transaction.type} · {transaction.method}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {formatDate(transaction.createdAt)}
                        {transaction.reference
                          ? ` · Ref ${transaction.reference}`
                          : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-medium">
                        {money(transaction.amount)}
                      </span>
                      <StatusBadge value={transaction.status} />
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
          {dashboard.paymentRequests.some(
            (request) => request.status === "failed",
          ) && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Recent M-Pesa attempts
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {dashboard.paymentRequests
                  .filter((request) => request.status === "failed")
                  .slice(0, 5)
                  .map((request) => (
                    <div
                      key={request._id}
                      className="flex flex-wrap items-center justify-between gap-2 text-sm"
                    >
                      <span>
                        {request.invoiceNumber} · {money(request.amount)}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {request.resultDesc || "Payment was not completed"}
                      </span>
                    </div>
                  ))}
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="support">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <TicketCheck className="size-4 text-primary" />
                  Support tickets
                </CardTitle>
                <CardDescription>
                  Track the requests you have submitted
                </CardDescription>
              </div>
              <Button size="sm" onClick={() => setTicketOpen(true)}>
                <Plus size={14} />
                New ticket
              </Button>
            </CardHeader>
            <CardContent className="space-y-3">
              {dashboard.tickets.length === 0 ? (
                <EmptyMessage>
                  You have not opened a support ticket.
                </EmptyMessage>
              ) : (
                dashboard.tickets.map((ticket) => (
                  <div
                    key={ticket._id}
                    className="rounded-lg border border-border p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-medium">{ticket.title}</p>
                      <StatusBadge value={ticket.status} />
                    </div>
                    <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">
                      {ticket.description}
                    </p>
                    <p className="mt-2 text-xs capitalize text-muted-foreground">
                      {ticket.category} · Opened {formatDate(ticket.createdAt)}
                    </p>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="usage">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Activity className="size-4 text-primary" />
                Recent connection sessions
              </CardTitle>
              <CardDescription>
                Latest 25 sessions recorded for your service
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {dashboard.sessions.length === 0 ? (
                <EmptyMessage>
                  No connection sessions have been recorded yet.
                </EmptyMessage>
              ) : (
                dashboard.sessions.map((session) => {
                  const gigaword = 4_294_967_296;
                  const received =
                    (session.inputOctets ?? 0) +
                    (session.inputGigawords ?? 0) * gigaword;
                  const sent =
                    (session.outputOctets ?? 0) +
                    (session.outputGigawords ?? 0) * gigaword;
                  return (
                    <div
                      key={session._id}
                      className="grid gap-2 rounded-lg border border-border p-3 sm:grid-cols-[1.4fr_1fr_1fr_1fr_auto] sm:items-center"
                    >
                      <div>
                        <p className="text-sm font-medium">
                          {formatDate(session.startTime)}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {session.stopTime
                            ? `Ended ${formatDate(session.stopTime)}`
                            : "Still connected"}
                        </p>
                      </div>
                      <p className="text-sm text-muted-foreground">
                        {formatDuration(session.sessionTime)}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        ↓ {formatBytes(received)}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        ↑ {formatBytes(sent)}
                      </p>
                      <StatusBadge value={session.status} />
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <ContactDialog
        key={`${subscriber._id}-${subscriber.phone}-${subscriber.email ?? ""}-${subscriber.address ?? ""}-${contactOpen}`}
        open={contactOpen}
        onOpenChange={setContactOpen}
        subscriber={subscriber}
      />
      <TicketDialog open={ticketOpen} onOpenChange={setTicketOpen} />
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 truncate text-sm font-medium">{value}</p>
    </div>
  );
}

function EmptyMessage({ children }: { children: React.ReactNode }) {
  return (
    <p className="py-5 text-center text-sm text-muted-foreground">{children}</p>
  );
}

function SummaryCard({
  label,
  value,
  icon,
  detail,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  detail: string;
}) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
          <span>{label}</span>
          <span className="text-primary [&_svg]:size-4">{icon}</span>
        </div>
        <p className="mt-3 truncate text-xl font-bold capitalize">{value}</p>
        <p className="mt-1 truncate text-xs text-muted-foreground">{detail}</p>
      </CardContent>
    </Card>
  );
}

export default function ClientPortalPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <PortalHeader />
      <AuthLoading>
        <LoadingDashboard />
      </AuthLoading>
      <Unauthenticated>
        <SignInPrompt />
      </Unauthenticated>
      <Authenticated>
        <PortalDashboard />
      </Authenticated>
      <footer className="border-t border-border px-4 py-5 text-center text-xs text-muted-foreground">
        Your subscriber information is only available to the sign-in account
        linked by your ISP.
      </footer>
    </div>
  );
}
