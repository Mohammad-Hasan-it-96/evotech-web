"use client";

import * as React from "react";
import { Copy, KeyRound, Loader2, TriangleAlert } from "lucide-react";
import { useMutation } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { createRecoveryCode, updateShopPhone } from "@/lib/api/resources";
import {
  ApiError,
  type DeviceRecoveryCode,
  type DeviceSubscription,
} from "@/lib/api/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

/**
 * Gives a multi-device shop back to its main phone (evotech-core ADR 0011, 5c).
 *
 * Whoever types the code gets the whole shop, so this window is built around where
 * the code goes: only to the shop's own number, never to the person who is asking.
 *
 * The code is created by a click and never by opening the window, because a new code
 * cancels the one the customer may already have. The server shows it once.
 */
export function RecoveryCodeDialog({ device }: { device: DeviceSubscription }) {
  const t = useTranslations("dashboard.devices.recovery");
  const locale = useLocale();

  const [open, setOpen] = React.useState(false);
  const [editingPhone, setEditingPhone] = React.useState(false);
  const [savedPhone, setSavedPhone] = React.useState<string | null>(null);

  const create = useMutation({
    mutationFn: () => createRecoveryCode(device.id),
    // Offline, the default is to wait and send the request later. A code made
    // minutes after the click would cancel a good one without anybody noticing.
    networkMode: "always",
  });

  const issued = create.data?.data;
  const errorCode = create.error instanceof ApiError ? create.error.code : null;
  const phoneMissing = errorCode === "SHOP_PHONE_MISSING";

  const onOpenChange = (next: boolean) => {
    // The answer is shown only once, so the window waits for it.
    if (create.isPending) return;

    setOpen(next);
    if (!next) {
      create.reset();
      setEditingPhone(false);
      setSavedPhone(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <button
          type="button"
          className="inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline"
        >
          <KeyRound className="size-3" />
          {t("action")}
        </button>
      </DialogTrigger>

      <DialogContent
        className="max-h-[85vh] overflow-y-auto"
        // A click beside the window must not throw away a code that nobody copied.
        onInteractOutside={(event) => {
          if (issued) event.preventDefault();
        }}
      >
        <DialogHeader>
          <DialogTitle>{t("title", { name: device.full_name ?? "—" })}</DialogTitle>
          <DialogDescription>{t("note")}</DialogDescription>
        </DialogHeader>

        {editingPhone || phoneMissing ? (
          <ShopPhoneForm
            deviceId={device.id}
            missing={phoneMissing}
            onBack={() => {
              setEditingPhone(false);
              if (phoneMissing) create.reset();
            }}
            onSaved={(phone) => {
              // The server has stopped the open code, because it went to the old
              // number. The next one needs its own click.
              create.reset();
              setEditingPhone(false);
              setSavedPhone(phone);
            }}
          />
        ) : issued ? (
          <IssuedCode issued={issued} onChangePhone={() => setEditingPhone(true)} />
        ) : (
          <>
            <div className="space-y-4">
              <div className="rounded-lg bg-muted/50 p-3 text-sm">
                <div className="font-medium">{device.full_name ?? "—"}</div>
                {/* Named, so that nobody takes it for the shop's own number. */}
                <div className="text-muted-foreground">
                  {t("profilePhone")} <bdi dir="ltr">{device.phone ?? "—"}</bdi>
                </div>
                {/* break-all: some ids are 64 characters, wider than a phone screen. */}
                <div className="mt-1 font-mono text-[11px] break-all text-muted-foreground/70">
                  {device.app_name} · {device.device_id}
                </div>
                {/* The same customer often has two rows. This tells the old phone
                    from the new one. */}
                {device.created_at ? (
                  <div className="mt-1 text-xs text-muted-foreground">
                    {t("since", {
                      date: new Date(device.created_at).toLocaleDateString(locale),
                    })}
                  </div>
                ) : null}
              </div>

              <ul className="list-disc space-y-1 ps-5 text-sm text-muted-foreground">
                <li>{t("ruleOldPhone")}</li>
                <li>{t("ruleSync")}</li>
                <li>{t("ruleReplaces")}</li>
              </ul>

              {savedPhone ? (
                <p className="text-sm">
                  {t("phone.current")} <bdi dir="ltr" className="font-medium">{savedPhone}</bdi>
                </p>
              ) : null}

              {create.isError ? (
                <p role="alert" className="text-sm text-destructive">
                  {t(errorCode === "SHOP_NOT_LINKED" ? "notLinked" : "failed")}
                </p>
              ) : null}
            </div>

            <DialogFooter>
              <Button
                variant="ghost"
                onClick={() => setEditingPhone(true)}
                disabled={create.isPending}
              >
                {t("phone.change")}
              </Button>
              <Button onClick={() => create.mutate()} disabled={create.isPending}>
                {create.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
                {t("create")}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/**
 * No button here closes the window. It could appear under a double-click on "Create",
 * and the code would be gone before anybody saw it.
 */
function IssuedCode({
  issued,
  onChangePhone,
}: {
  issued: DeviceRecoveryCode;
  onChangePhone: () => void;
}) {
  const t = useTranslations("dashboard.devices.recovery");
  const locale = useLocale();

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(issued.code);
      toast.success(t("copied"));
    } catch {
      toast.error(t("copyFailed"));
    }
  };

  return (
    <div className="space-y-4">
      {/* Above the code on purpose: both must be read before it is copied. */}
      {issued.shop_is_empty ? <Warning>{t("shopIsEmpty")}</Warning> : null}
      {issued.phones_differ ? (
        <Warning>
          {t("phonesDiffer")}{" "}
          <bdi dir="ltr" className="font-medium">{issued.profile_phone}</bdi>
        </Warning>
      ) : null}

      <div className="space-y-1">
        <p className="text-sm font-medium">{t("sendTo")}</p>
        <div className="flex flex-wrap items-center justify-between gap-x-3">
          <bdi dir="ltr" className="text-lg font-semibold">{issued.send_to}</bdi>
          <Button size="sm" variant="ghost" onClick={onChangePhone}>
            {t("phone.change")}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">{t("sendToHint")}</p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/60 p-3">
        <code dir="ltr" className="font-mono text-2xl font-semibold tracking-widest select-all">
          {issued.code}
        </code>
        <Button size="sm" variant="secondary" onClick={copy}>
          <Copy className="size-4" />
          {t("copy")}
        </Button>
      </div>

      <p className="text-xs text-muted-foreground">
        {t("validity", {
          date: new Date(issued.expires_at).toLocaleString(locale, {
            dateStyle: "medium",
            timeStyle: "short",
          }),
        })}
      </p>
    </div>
  );
}

function ShopPhoneForm({
  deviceId,
  missing,
  onBack,
  onSaved,
}: {
  deviceId: string;
  missing: boolean;
  onBack: () => void;
  onSaved: (phone: string) => void;
}) {
  const t = useTranslations("dashboard.devices.recovery.phone");

  // Starts empty even when the profile has a number: the app can change that one, and
  // the number saved here is where the code goes.
  const [phone, setPhone] = React.useState("");

  const save = useMutation({
    mutationFn: () => updateShopPhone(deviceId, phone.trim()),
    networkMode: "always",
    onSuccess: ({ data }) => onSaved(data.shop_phone),
  });

  const invalid = save.error instanceof ApiError && save.error.code === "VALIDATION_FAILED";

  return (
    <>
      <form
        id="shop-phone-form"
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate();
        }}
      >
        {missing ? <Warning>{t("missing")}</Warning> : null}

        <div className="space-y-2">
          <Label htmlFor="shop-phone">{t("label")}</Label>
          <Input
            id="shop-phone"
            type="tel"
            dir="ltr"
            // Off, or the browser offers the number of the customer before this one.
            autoComplete="off"
            autoFocus
            required
            minLength={6}
            maxLength={50}
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            aria-invalid={invalid}
          />
          {save.isError ? (
            <p role="alert" className="text-sm text-destructive">
              {t(invalid ? "invalid" : "failed")}
            </p>
          ) : null}
          <p className="text-xs text-muted-foreground">{t("hint")}</p>
        </div>
      </form>

      <DialogFooter>
        <Button variant="ghost" onClick={onBack} disabled={save.isPending}>
          {t("back")}
        </Button>
        <Button type="submit" form="shop-phone-form" disabled={save.isPending}>
          {save.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
          {t("save")}
        </Button>
      </DialogFooter>
    </>
  );
}

function Warning({ children }: { children: React.ReactNode }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
    >
      <TriangleAlert className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </div>
  );
}
