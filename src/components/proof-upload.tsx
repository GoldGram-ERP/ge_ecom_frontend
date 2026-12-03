"use client";

import { useRouter } from "next/navigation";
import { type ChangeEvent, useRef, useState } from "react";
import { fmt } from "@/i18n";
import { Button } from "./controls";
import { useI18n } from "./Providers";

/** The same limits the server enforces, so a wrong file is refused before it is sent. */
const TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_BYTES = 2 * 1024 * 1024;
/** Screenshots one upload may carry (the server's MAX_PROOFS_PER_UPLOAD). */
export const MAX_PROOFS_PER_UPLOAD = 5;

type Texts = ReturnType<typeof useI18n>["t"];

/** Why these pictures cannot be sent, or null when they all can. */
function pictureError(files: readonly File[], t: Texts): string | null {
  if (files.some((file) => !TYPES.includes(file.type))) return t.checkout.proofErrType;
  if (files.some((file) => file.size > MAX_BYTES)) return t.checkout.proofErrSize;
  if (files.length > MAX_PROOFS_PER_UPLOAD) return fmt(t.checkout.proofErrMany, { max: MAX_PROOFS_PER_UPLOAD });
  return null;
}

/** Sends the screenshots (and the transfer reference, when given) in one request: all are kept, or none. */
async function sendProofs(orderId: number, files: readonly File[], guestToken?: string, reference?: string): Promise<void> {
  const body = new FormData();
  if (reference) body.append("reference", reference);
  for (const file of files) body.append("file", file);
  const response = await fetch(`/api/orders/${orderId}/proof`, {
    method: "POST",
    body,
    headers: guestToken ? { "X-Order-Token": guestToken } : undefined,
  });
  if (response.ok) return;
  const code = ((await response.json().catch(() => null)) as { code?: string } | null)?.code;
  throw new Error(code ?? String(response.status));
}

function sendErrorText(error: unknown, t: Texts): string {
  return error instanceof Error && error.message === "TOO_MANY_PROOFS" ? t.checkout.proofErrFull : t.checkout.proofErrSend;
}

/**
 * Sends the customer's transfer screenshots for one of their orders: one or several at once,
 * as soon as they are picked. The staff see every picture beside the order (a top-up after a
 * new price is kept beside the first payment). `label` names the button when the screenshot
 * is for a remaining amount.
 */
export function ProofUpload({
  orderId,
  sent = false,
  label,
  guestToken,
}: {
  orderId: number;
  sent?: boolean;
  label?: string;
  /** A guest's order is opened by its token instead of a session. */
  guestToken?: string;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const picker = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<"idle" | "sending" | "sent">(sent ? "sent" : "idle");
  const [error, setError] = useState<string | null>(null);

  async function send(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    // so that picking the same files again still counts as a change
    event.target.value = "";
    if (!files.length) return;
    const refused = pictureError(files, t);
    if (refused) return setError(refused);
    const before = state;
    setState("sending");
    setError(null);
    try {
      await sendProofs(orderId, files, guestToken);
      setState("sent");
      // the account's amounts (paid, remaining, to pay) are worked out on the server
      router.refresh();
    } catch (err) {
      setState(before);
      setError(sendErrorText(err, t));
    }
  }

  return (
    <div className="proof">
      {/* The browser's own file control stays hidden; the button opens its picker. */}
      <input ref={picker} type="file" accept={TYPES.join(",")} multiple hidden tabIndex={-1} aria-hidden="true" onChange={send} />
      <Button type="button" className="proof-btn" disabled={state === "sending"} onClick={() => picker.current?.click()}>
        {state === "sending" ? t.checkout.proofSending : state === "sent" ? t.checkout.proofAdd : (label ?? t.checkout.proofSend)}
      </Button>
      <span className={`proof-note${error ? " bad" : state === "sent" ? " ok" : ""}`} aria-live="polite">
        {error ?? (state === "sent" ? t.checkout.proofSent : t.checkout.proofHint)}
      </span>
    </div>
  );
}

/**
 * The step right after an order is placed: the customer writes the reference number of their
 * transfer and picks one or more screenshots, then one button sends them all. `onSent` runs
 * once the server has them, so the page can hide this form and move on.
 */
export function PaymentConfirm({
  orderId,
  guestToken,
  onSent,
}: {
  orderId: number;
  /** A guest's order is opened by its token instead of a session. */
  guestToken?: string;
  onSent: () => void;
}) {
  const { t } = useI18n();
  const picker = useRef<HTMLInputElement>(null);
  const [reference, setReference] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function pick(event: ChangeEvent<HTMLInputElement>) {
    const chosen = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (!chosen.length) return;
    // Each pick adds to the screenshots already chosen.
    const next = [...files, ...chosen];
    const refused = pictureError(next, t);
    if (refused) return setError(refused);
    setError(null);
    setFiles(next);
  }

  function remove(index: number) {
    setFiles((current) => current.filter((_, i) => i !== index));
    setError(null);
  }

  async function submit() {
    const text = reference.trim();
    if (text.length < 2) return setError(t.checkout.confirmErrRef);
    if (!files.length) return setError(t.checkout.confirmErrFile);
    setBusy(true);
    setError(null);
    try {
      await sendProofs(orderId, files, guestToken, text);
      onSent();
    } catch (err) {
      setError(sendErrorText(err, t));
      setBusy(false);
    }
  }

  return (
    <div className="pay-confirm">
      <h3>{t.checkout.confirmTitle}</h3>
      <p>{t.checkout.confirmHint}</p>
      <label className="f wide">
        <span>
          {t.checkout.paymentReference}
          <em>*</em>
        </span>
        <input id="co-paymentReference" dir="ltr" type="text" autoComplete="off" maxLength={60} placeholder={t.checkout.paymentReferencePh} value={reference} onChange={(event) => setReference(event.target.value)} />
      </label>
      {files.length > 0 && (
        <ul className="proof-files">
          {files.map((file, index) => (
            <li key={`${index}-${file.name}-${file.size}`}>
              <span dir="auto">{file.name}</span>
              <Button type="button" className="proof-remove" disabled={busy} aria-label={fmt(t.checkout.proofRemoveLabel, { name: file.name })} onClick={() => remove(index)}>
                {t.checkout.proofRemove}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="proof">
        {/* The browser's own file control stays hidden; the button opens its picker. */}
        <input ref={picker} type="file" accept={TYPES.join(",")} multiple hidden tabIndex={-1} aria-hidden="true" onChange={pick} />
        {files.length < MAX_PROOFS_PER_UPLOAD && (
          <Button type="button" className="proof-btn" disabled={busy} onClick={() => picker.current?.click()}>
            {files.length ? t.checkout.proofAdd : t.checkout.proofSend}
          </Button>
        )}
        <span className="proof-note">{t.checkout.proofHint}</span>
      </div>
      {error && <p className="proof-note bad" role="alert">{error}</p>}
      <Button type="button" className="gold-btn" disabled={busy} onClick={() => void submit()}>
        {busy ? t.checkout.confirmSending : t.checkout.confirmSend}
      </Button>
    </div>
  );
}
