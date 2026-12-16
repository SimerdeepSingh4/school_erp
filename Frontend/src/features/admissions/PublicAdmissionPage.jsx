import { apiRequest } from "@/api/client.js";
import { useEffect, useRef, useState } from "react";
import { submitAdmissionApplication } from "@/api/admissions.api.js";
import { SchoolBrandMark } from "@/components/common/SchoolBrandMark.jsx";
import { Button } from "@/components/ui/button.jsx";
import { AdmissionFormFields } from "./AdmissionFormFields.jsx";

export function PublicAdmissionPage() {
  const [showApplicationForm, setShowApplicationForm] = useState(false);
  const [submissionMessage, setSubmissionMessage] = useState("");
  const [submissionError, setSubmissionError] = useState("");
  const key = useRef(crypto.randomUUID());
  const [statusMessage, setStatusMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (showApplicationForm) {
      document.getElementById("application-form")?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }
  }, [showApplicationForm]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    setSubmissionError("");
    setSubmissionMessage("");
    setIsSubmitting(true);
    try {
      const formData = new FormData(form);
      const body = Object.fromEntries(formData.entries());
      const result = await submitAdmissionApplication({ ...body, submissionKey: key.current });
      setSubmissionMessage(`Application submitted. Reference: ${result.application.applicationReference}`);
      key.current = crypto.randomUUID();
      form.reset();
    } catch (error) {
      setSubmissionError(error.message || "Could not submit the application.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="min-h-svh bg-background text-foreground">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-5xl items-center px-6 py-4">
          <SchoolBrandMark />
        </div>
      </header>

      <section className="mx-auto grid max-w-5xl gap-8 px-6 py-16 md:grid-cols-[1fr_auto] md:items-center md:py-24">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-primary">Admissions</p>
          <h1 className="mt-3 text-4xl font-bold tracking-tight md:text-5xl">Apply for admission</h1>
          <p className="mt-5 max-w-2xl text-lg text-muted-foreground">
            Submit the student and guardian details to begin the school admission process.
          </p>
        </div>
        <Button
          type="button"
          size="lg"
          aria-expanded={showApplicationForm}
          aria-controls="application-form"
          onClick={() => setShowApplicationForm(true)}
        >
          Apply Now
        </Button>
      </section>

      <details className="management mx-auto max-w-5xl p-6">
        <summary>Check application status</summary>
        <form
          className="grid gap-3 mt-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const fields = Object.fromEntries(new FormData(e.currentTarget));
            try {
              const data = await apiRequest("/api/v1/admissions/public/status", {
                method: "POST",
                body: JSON.stringify(fields),
              });
              setStatusMessage(data.reference + " · " + data.status.replaceAll("_", " "));
            } catch (error) {
              setStatusMessage(error.message);
            }
          }}
        >
          <label>
            Application reference <input required name="reference" />
          </label>
          <label>
            Private code issued by the school <input required type="password" name="accessCode" />
          </label>
          <Button type="submit">Check status</Button>
          <p role="status">{statusMessage}</p>
        </form>
      </details>
      {showApplicationForm && (
        <section id="application-form" className="border-t border-border bg-card px-6 py-14">
          <form className="mx-auto grid max-w-2xl gap-5" onSubmit={handleSubmit}>
            <div>
              <h2 className="text-2xl font-bold">Admission application</h2>
              <p className="mt-2 text-muted-foreground">Enter the student and guardian details below.</p>
            </div>

            <AdmissionFormFields disabled={isSubmitting} />

            <Button type="submit" size="lg" className="justify-self-start" disabled={isSubmitting}>
              {isSubmitting ? "Submitting…" : "Submit Application"}
            </Button>

            {submissionMessage && (
              <p role="status" className="text-sm font-semibold text-success">
                {submissionMessage}
              </p>
            )}
            {submissionError && (
              <p role="alert" className="text-sm text-destructive">
                {submissionError}
              </p>
            )}
          </form>
        </section>
      )}
    </main>
  );
}
