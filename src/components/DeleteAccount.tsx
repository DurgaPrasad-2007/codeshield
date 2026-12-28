"use client";

import { useActionState, useRef } from "react";
import { removeAccount } from "@/app/auth-actions";
import { Banner } from "./ui";

export function DeleteAccount() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, action, pending] = useActionState(removeAccount, {});

  return (
    <>
      <button onClick={() => dialog.current?.showModal()} className="btn btn-danger">
        Delete account
      </button>
      <dialog ref={dialog} aria-labelledby="delete-account-title" className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-2xl border bg-card p-6 text-foreground shadow-overlay">
        <h2 id="delete-account-title" className="section-title">
          Delete your account?
        </h2>
        <p className="hint mt-2">Your profile, scans, findings and audit log are removed for good. This cannot be undone.</p>
        <form action={action} className="mt-4 space-y-4">
          {state.error && <Banner notice={{ kind: "err", text: state.error }} />}
          <label className="block text-sm font-medium">
            Enter your password to confirm
            <input required type="password" name="current" autoComplete="current-password" className="input mt-1.5" />
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => dialog.current?.close()} className="btn btn-secondary">
              Keep account
            </button>
            <button disabled={pending} className="btn btn-danger-solid">
              {pending ? "Deleting…" : "Delete for good"}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
