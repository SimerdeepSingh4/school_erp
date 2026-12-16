import { useState } from "react";
import { apiRequest } from "@/api/client.js";
import { authClient } from "@/api/neonAuthClient.js";
import { fetchJwtToken } from "@/api/authToken.js";
import { Button } from "@/components/ui/button.jsx";

export function ActivationPage() {
  const [message, setMessage] = useState("");
  const [loans, setLoans] = useState(null);
  const [mode, setMode] = useState("login");
  const [busy, setBusy] = useState(false);
  return (
    <main className="management max-w-lg mx-auto my-12 p-6 bg-card rounded-xl">
      <h1>Activate an invitation</h1>
      <form
        className="grid gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          const { email, password, name, kind, code, mode } = Object.fromEntries(
            new FormData(e.currentTarget),
          );
          setBusy(true);
          setLoans(null);
          try {
            const result =
              mode === "create"
                ? await authClient.signUp.email({ name, email, password })
                : await authClient.signIn.email({ email, password });
            if (result.error) throw Error(result.error.message);
            if (mode === "create") {
              setMessage("Verify your email, then choose Sign in and enter your invitation code.");
              return;
            }
            const token = await fetchJwtToken(authClient);
            if (mode !== "loans")
              await apiRequest("/api/v1/invitations/accept", {
                method: "POST",
                token,
                body: JSON.stringify({ code, kind }),
              });
            if (kind === "student" && mode !== "loans") {
              sessionStorage.removeItem("school-erp:signed-out");
              window.location.assign(`${import.meta.env.BASE_URL}student`);
              return;
            }
            if (mode === "loans") {
              const data = await apiRequest("/api/v1/invitations/my-loans", { token });
              setLoans(data.loans);
              setMessage("Your library history");
              return;
            }
            sessionStorage.removeItem("school-erp:signed-out");
            setMessage("Invitation accepted.");
            if (kind === "staff") window.location.assign("/");
          } catch (error) {
            setMessage(error.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          Invitation{" "}
          <select name="kind">
            <option value="staff">Staff</option>
            <option value="guardian">Guardian</option>
            <option value="student">Student</option>
          </select>
        </label>
        <label>
          Account{" "}
          <select name="mode" value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="loans">View my student loans</option>
            <option value="login">Sign in</option>
            <option value="create">Create account</option>
          </select>
        </label>
        <label>
          Full name <input name="name" required={mode === "create"} />
        </label>
        <label>
          Invited email <input name="email" type="email" required />
        </label>
        <label>
          Password <input name="password" type="password" required />
        </label>
        <label>
          Private invitation code{" "}
          <input name="code" required={mode !== "loans"} disabled={mode === "loans"} />
        </label>
        <Button type="submit" disabled={busy}>
          Continue
        </Button>
        <p role="status">{message}</p>
        {loans?.map((l, i) => (
          <p key={i}>
            {l.title} · {l.accession} · {l.returned_at ? "Returned" : "Due " + l.due_on}
          </p>
        ))}
        {loans?.length === 0 && <p>No loans available.</p>}
        {loans && (
          <Button
            type="button"
            onClick={async () => {
              setLoans(null);
              setMessage("");
              await authClient.signOut();
            }}
          >
            Sign out
          </Button>
        )}
        <a href="/">Return to sign in</a>
      </form>
    </main>
  );
}
