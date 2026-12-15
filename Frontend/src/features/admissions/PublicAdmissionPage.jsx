import { useEffect, useState } from "react";
import { submitAdmissionApplication } from "@/api/admissions.api.js";
import { SchoolBrandMark } from "@/components/common/SchoolBrandMark.jsx";
import { Button } from "@/components/ui/button.jsx";
import { AdmissionFormFields } from "./AdmissionFormFields.jsx";

export function PublicAdmissionPage() {
  const [showApplicationForm, setShowApplicationForm] = useState(false);
  const [submissionMessage, setSubmissionMessage] = useState("");
  const [submissionError, setSubmissionError] = useState("");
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
      const result = await submitAdmissionApplication(body);
      setSubmissionMessage(
        `Application submitted. Reference: ${result.application.applicationReference}`
      );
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
          <p className="text-sm font-semibold uppercase tracking-wide text-primary">
            Admissions
          </p>
          <h1 className="mt-3 text-4xl font-bold tracking-tight md:text-5xl">
            Apply for admission
          </h1>
          <p className="mt-5 max-w-2xl text-lg text-muted-foreground">
            Submit the student and guardian details to begin the school admission
            process.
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

      {showApplicationForm && (
        <section
          id="application-form"
          className="border-t border-border bg-card px-6 py-14"
        >
          <form
            className="mx-auto grid max-w-2xl gap-5"
            onSubmit={handleSubmit}
          >
            <div>
              <h2 className="text-2xl font-bold">Admission application</h2>
              <p className="mt-2 text-muted-foreground">
                Enter the student and guardian details below.
              </p>
            </div>

            <AdmissionFormFields disabled={isSubmitting} />

            <Button
              type="submit"
              size="lg"
              className="justify-self-start"
              disabled={isSubmitting}
            >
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