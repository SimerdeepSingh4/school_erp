import { useEffect, useState } from "react";
import {
  getAdmissionApplication,
  listAdmissionApplications,
} from "@/api/admissions.api.js";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { buttonVariants } from "@/components/ui/button-variants.js";
import {
  DataState,
  Panel,
  WorkspaceTable,
} from "@/components/ui/workspace.jsx";

function formatDate(value) {
  if (!value) return "-";
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function statusLabel(status) {
  return status
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export function AdmissionsPage({ token }) {
  const [applications, setApplications] = useState([]);
  const [selectedApplication, setSelectedApplication] = useState(null);
  const [error, setError] = useState("");
  const [detailError, setDetailError] = useState("");
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    listAdmissionApplications(token, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setApplications(result.applications);
        }
      })
      .catch((requestError) => {
        if (!controller.signal.aborted) {
          setError(requestError.message || "Could not load applications.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [attempt, token]);

  useEffect(() => {
    const refreshApplications = () => {
      setAttempt((value) => value + 1);
    };
    window.addEventListener("focus", refreshApplications);
    return () => window.removeEventListener("focus", refreshApplications);
  }, []);

  const openApplication = async (applicationId) => {
    setSelectedApplication(null);
    setDetailError("");
    setDetailLoading(true);
    try {
      const result = await getAdmissionApplication(token, applicationId);
      setSelectedApplication(result.application);
    } catch (requestError) {
      setDetailError(requestError.message || "Could not load application.");
    } finally {
      setDetailLoading(false);
    }
  };

  const backToList = () => {
    setSelectedApplication(null);
    setDetailError("");
  };

  return (
    <div className="space-y-4">
      <PageHeader title="Admissions" />
      <Panel
        title={
          detailLoading || detailError
            ? "Applicant details"
            : selectedApplication
              ? "Applicant details"
              : "Student applications"
        }
        action={
          detailLoading || detailError || selectedApplication ? (
            <button
              type="button"
              className={buttonVariants({ variant: "outline", size: "lg" })}
              onClick={backToList}
            >
              Back to list
            </button>
          ) : (
            <a
              href={`${import.meta.env.BASE_URL}admission`}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonVariants({ size: "lg" })}
            >
              Apply
            </a>
          )
        }
      >
        {detailLoading ? (
          <DataState kind="loading">Loading applicant details…</DataState>
        ) : detailError ? (
          <DataState kind="error">{detailError}</DataState>
        ) : selectedApplication ? (
          <ApplicantDetails application={selectedApplication} />
        ) : loading ? (
          <DataState kind="loading">Loading applications…</DataState>
        ) : error ? (
          <DataState
            kind="error"
            onRetry={() => {
              setError("");
              setLoading(true);
              setAttempt((value) => value + 1);
            }}
          >
            {error}
          </DataState>
        ) : applications.length === 0 ? (
          <DataState>No applications submitted yet.</DataState>
        ) : (
          <WorkspaceTable
            caption="Submitted admission applications"
            columns={[
              { label: "Reference" },
              { label: "Student" },
              { label: "Class" },
              { label: "Guardian" },
              { label: "Status" },
              { label: "Submitted" },
              { label: "Action" },
            ]}
          >
            {applications.map((application) => (
              <tr key={application.id}>
                <td className="font-semibold">
                  {application.applicationReference}
                </td>
                <td>{application.studentName}</td>
                <td>{application.applyingClass}</td>
                <td>
                  <div>{application.guardianName}</div>
                  <div className="text-xs text-muted-foreground">
                    {application.guardianPhone}
                  </div>
                </td>
                <td>{statusLabel(application.status)}</td>
                <td className="whitespace-nowrap">
                  {formatDate(application.submittedAt)}
                </td>
                <td>
                  <button
                    type="button"
                    className="font-semibold text-primary underline-offset-4 hover:underline"
                    onClick={() => openApplication(application.id)}
                  >
                    View
                  </button>
                </td>
              </tr>
            ))}
          </WorkspaceTable>
        )}
      </Panel>
    </div>
  );
}

function ApplicantDetails({ application }) {
  return (
    <div className="p-4 sm:p-5">
      <div className="mb-5 rounded-xl border border-border bg-muted/40 p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Application reference
            </p>
            <p className="mt-1 text-xl font-bold text-foreground">
              {application.applicationReference}
            </p>
          </div>
          <span className="w-fit rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
            {statusLabel(application.status)}
          </span>
        </div>
        <div className="mt-4 grid gap-3 border-t border-border pt-4 sm:grid-cols-2">
          <Detail label="Student" value={application.studentName} />
          <Detail label="Submitted" value={formatDate(application.submittedAt)} />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <DetailSection title="Student information">
          <Detail label="Full name" value={application.studentName} />
          <Detail label="Date of birth" value={application.dateOfBirth} />
          <Detail label="Gender" value={statusLabel(application.gender)} />
          <Detail label="Applying class" value={application.applyingClass} />
          <Detail label="Academic session" value={application.academicSession} />
        </DetailSection>

        <DetailSection title="Guardian information">
          <Detail label="Full name" value={application.guardianName} />
          <Detail
            label="Relationship"
            value={application.guardianRelationship}
          />
          <Detail label="Email" value={application.guardianEmail || "-"} />
          <Detail label="Phone" value={application.guardianPhone} />
        </DetailSection>

        <DetailSection title="Address" className="lg:col-span-2">
          <Detail label="Home address" value={application.address} />
          <Detail label="Additional notes" value={application.notes || "-"} />
        </DetailSection>
      </div>
    </div>
  );
}

function DetailSection({ title, children, className = "" }) {
  return (
    <section
      className={`rounded-xl border border-border bg-card p-4 shadow-sm ${className}`}
    >
      <h3 className="mb-4 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
        {title}
      </h3>
      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
        {children}
      </dl>
    </section>
  );
}

function Detail({ label, value }) {
  return (
    <div className="grid gap-1 rounded-lg bg-muted/35 px-3 py-2.5">
      <dt className="text-xs font-semibold uppercase text-muted-foreground">
        {label}
      </dt>
      <dd className="break-words">{value}</dd>
    </div>
  );
}
