import {
  ArrowRight,
  ChevronDown,
  CircleAlert,
  CircleHelp,
  Eye,
  EyeOff,
  LoaderCircle,
} from "lucide-react";
import { SchoolBrandMark } from "@/components/common/SchoolBrandMark.jsx";
import { Button } from "@/components/ui/button.jsx";
import { useLoginForm } from "../hooks/useLoginForm.js";

const inputClassName =
  "login-control block w-full border border-input bg-card py-2.5 pl-[clamp(1rem,1.35vw,1.5rem)] text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/**
 * Sign-in form panel for School ERP users.
 * @param {{ onAuthenticated?: (session: { token: string, user: object }) => void }} props
 */
export function LoginForm({ onAuthenticated }) {
  const {
    showPassword,
    status,
    isSubmitting,
    togglePasswordVisibility,
    handleSubmit,
  } = useLoginForm({ onSuccess: onAuthenticated });
  const PasswordIcon = showPassword ? EyeOff : Eye;
  const passwordAction = showPassword ? "Hide password" : "Show password";

  return (
    <section
      aria-labelledby="sign-in-title"
      className="grid min-w-0 content-center px-6 py-7 sm:px-10 md:px-8 md:py-12 lg:pr-8 lg:pl-16"
    >
      <div className="mx-auto w-full max-w-[clamp(24rem,28.65vw,31.5rem)]">
        <SchoolBrandMark
          className="login-brand mb-8 md:hidden"
          markClassName="login-brand-mark"
        />

        <h1 id="sign-in-title" className="login-sign-in-title">
          Sign in
        </h1>
        <p className="login-form-description mt-2">
          Use the email registered with your school.
        </p>

        <form
          className="mt-7 grid gap-[clamp(1rem,1.2vw,1.5rem)]"
          onSubmit={handleSubmit}
        >
          <div className="grid gap-2">
            <label htmlFor="username" className="login-field-label leading-tight font-semibold">
              Email address
            </label>
            <input
              id="username"
              name="username"
              type="email"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="you@school.edu"
              required
              className={`${inputClassName} pr-3`}
            />
          </div>

          <div className="grid gap-2">
            <label htmlFor="password" className="login-field-label leading-tight font-semibold">
              Password
            </label>
            <div className="relative">
              <input
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                placeholder="Enter your password"
                required
                className={`${inputClassName} pr-13`}
              />
              <button
                type="button"
                aria-label={passwordAction}
                aria-controls="password"
                onClick={togglePasswordVisibility}
                className="absolute inset-y-0 right-1 my-auto grid size-11 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-primary focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-ring"
              >
                <PasswordIcon
                  className="size-[clamp(1.25rem,1.65vw,1.625rem)]"
                  aria-hidden="true"
                />
              </button>
            </div>
          </div>

          <Button
            type="submit"
            disabled={isSubmitting}
            className="login-control mt-2 w-full gap-3 font-bold hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {isSubmitting && (
              <LoaderCircle
                className="size-[18px] motion-safe:animate-spin"
                aria-hidden="true"
              />
            )}
            {isSubmitting ? "Signing in…" : "Sign in"}
            {!isSubmitting && (
              <ArrowRight
                className="size-[clamp(1.25rem,1.65vw,1.625rem)]"
                aria-hidden="true"
              />
            )}
          </Button>

          <div
            role="alert"
            className={
              status
                ? "flex items-start gap-2 rounded-md bg-error-surface p-3 text-sm text-destructive"
                : "sr-only"
            }
          >
            {status && (
              <>
                <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <p>{status}</p>
              </>
            )}
          </div>
        </form>

        <details className="group mt-[clamp(1.5rem,2vw,2.125rem)] border-t border-border pt-2 text-sm">
          <summary className="login-help-summary flex min-h-(--login-control-height) cursor-pointer list-none items-center gap-3 rounded-md font-bold text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
            <CircleHelp
              className="size-[clamp(1.25rem,1.65vw,1.625rem)] shrink-0"
              aria-hidden="true"
            />
            Need help signing in?
            <ChevronDown
              className="ml-auto size-[clamp(1rem,1.4vw,1.5rem)] shrink-0 group-open:rotate-180"
              aria-hidden="true"
            />
          </summary>
          <p className="pb-2 pl-[clamp(2rem,2.35vw,2.375rem)] text-base text-muted-foreground">
            Contact your school administrator for a password reset or help accessing your account.
          </p>
        </details>
      </div>
    </section>
  );
}
