import { useEffect, useState } from "react";
import { fetchSchoolSettings, updateSchoolSettings } from "@/api/admin.api.js";
import { SchoolBrandMark } from "@/components/common/SchoolBrandMark.jsx";
import { Button } from "@/components/ui/button.jsx";
import { SchoolSetupPage } from "@/features/school-setup/SchoolSetupPage.jsx";

/**
 * Post-login workspace verifying authenticated API access and admin settings.
 * @param {{ user: { fullName: string, email: string, roles: string[] }, token: string, initialSchool?: { name: string, code: string } | null, onSignOut: () => void }} props
 */
export function WorkspacePage({ user, token, initialSchool, onSignOut }) {
  const isAdmin = user.roles.includes("admin");
  const isTeacher = user.roles.includes("teacher");
  const [page, setPage] = useState(isAdmin ? "settings" : "classes");
  const [school, setSchool] = useState(initialSchool ?? null);
  const [name, setName] = useState(initialSchool?.name ?? "");
  const [code, setCode] = useState(initialSchool?.code ?? "");
  const [loadError, setLoadError] = useState("");
  const [saveMessage, setSaveMessage] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isAdmin || initialSchool) return;
    let active = true;

    fetchSchoolSettings(token)
      .then((data) => {
        if (!active) return;
        setSchool(data.school);
        setName(data.school.name);
        setCode(data.school.code);
      })
      .catch((error) => {
        if (!active) return;
        setLoadError(error.message || "Couldn't load school settings.");
      });

    return () => {
      active = false;
    };
  }, [isAdmin, initialSchool, token]);

  const handleSaveSettings = async (event) => {
    event.preventDefault();
    setSaveMessage("");
    setLoadError("");
    setIsSaving(true);
    try {
      const data = await updateSchoolSettings(token, { name, code });
      setSchool(data.school);
      setName(data.school.name);
      setCode(data.school.code);
      setSaveMessage("School settings saved.");
    } catch (error) {
      setLoadError(error.message || "Couldn't save school settings.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f7fbfa] text-[#142524]">
      <header className="border-b border-[#d5e0de] bg-white px-6 py-4">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4">
          <SchoolBrandMark />
          <div className="flex items-center gap-4">
            <div className="text-right text-sm">
              <p className="font-semibold text-[#142524]">{user.fullName}</p>
              <p className="text-xs text-[#5b6b69]">
                {user.email} · {user.roles.join(", ") || "no roles"}
              </p>
            </div>
            <Button variant="outline" type="button" onClick={onSignOut}>
              Sign out
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-8">
        {(isAdmin || isTeacher) && (
          <nav aria-label="Workspace" className="mb-6 flex flex-wrap gap-2 border-b border-border">
            {isAdmin && <button type="button" onClick={() => setPage("settings")} aria-current={page === "settings" ? "page" : undefined} className={`border-b-2 px-3 py-3 text-sm font-semibold ${page === "settings" ? "border-primary text-primary" : "border-transparent text-muted-foreground"}`}>School settings</button>}
            {isAdmin && <button type="button" onClick={() => setPage("setup")} aria-current={page === "setup" ? "page" : undefined} className={`border-b-2 px-3 py-3 text-sm font-semibold ${page === "setup" ? "border-primary text-primary" : "border-transparent text-muted-foreground"}`}>School setup</button>}
            {isTeacher && <button type="button" onClick={() => setPage("classes")} aria-current={page === "classes" ? "page" : undefined} className={`border-b-2 px-3 py-3 text-sm font-semibold ${page === "classes" ? "border-primary text-primary" : "border-transparent text-muted-foreground"}`}>My classes</button>}
          </nav>
        )}
        {page === "setup" && isAdmin ? (
          <SchoolSetupPage key="admin" token={token} schoolName={school?.name} />
        ) : page === "classes" && isTeacher ? (
          <SchoolSetupPage key="teacher" token={token} teacherView />
        ) : isAdmin ? (
          <section className="rounded-[10px] border border-[#d5e0de] bg-white p-6">
            <h1 className="text-2xl font-bold text-[#142524]">
              School settings
            </h1>

            {loadError ? (
              <p className="mt-4 rounded-md bg-[#fbecef] px-3 py-2 text-sm text-[#a22c34]">
                {loadError}
              </p>
            ) : null}

            {school ? (
              <form
                className="mt-6 grid max-w-md gap-4"
                onSubmit={handleSaveSettings}
              >
                <label className="grid gap-1.5 text-sm font-semibold text-[#253634]">
                  School name
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    className="h-11 rounded-[10px] border border-[#cbd8d6] px-3.5 text-base font-normal text-[#142524] outline-none focus:border-[#0f6b64]"
                  />
                </label>

                <label className="grid gap-1.5 text-sm font-semibold text-[#253634]">
                  School code
                  <input
                    type="text"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    required
                    className="h-11 rounded-[10px] border border-[#cbd8d6] px-3.5 text-base font-normal text-[#142524] outline-none focus:border-[#0f6b64]"
                  />
                </label>

                <div className="flex items-center gap-3">
                  <Button
                    type="submit"
                    disabled={isSaving}
                    className="h-10 rounded-[10px] bg-[#0f6b64] px-5 font-semibold text-white hover:bg-[#0b5751]"
                  >
                    {isSaving ? "Saving..." : "Save settings"}
                  </Button>
                  {saveMessage ? (
                    <span className="text-sm font-semibold text-[#226247]">
                      {saveMessage}
                    </span>
                  ) : null}
                </div>
              </form>
            ) : !loadError ? (
              <p className="mt-4 text-sm text-[#5b6b69]">Loading settings...</p>
            ) : null}
          </section>
        ) : (
          <section className="rounded-[10px] border border-[#d5e0de] bg-white p-6">
            <h1 className="text-2xl font-bold text-[#142524]">
              Signed in to School ERP
            </h1>
            <p className="mt-2 text-sm text-[#5b6b69]">
              Your account has role(s):{" "}
              <strong className="text-[#142524]">
                {user.roles.join(", ") || "none"}
              </strong>
              . Administrator settings are restricted to admin accounts.
            </p>
          </section>
        )}
      </main>
    </div>
  );
}
