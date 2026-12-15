import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { buttonVariants } from "@/components/ui/button-variants.js";
import { Panel } from "@/components/ui/workspace.jsx";

export function AdmissionPortalPage() {
  return (
    <div className="space-y-4">
      <PageHeader title="Admission portal" />
      <Panel title="Online admission">
        <div className="flex min-h-40 items-center justify-center p-6">
          <a
            href={`${import.meta.env.BASE_URL}admission`}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonVariants({ size: "lg" })}
          >
            Apply
          </a>
        </div>
      </Panel>
    </div>
  );
}
