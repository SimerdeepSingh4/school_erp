import {
  ArrowRight,
  ChevronDown,
  CircleAlert,
  CircleHelp,
  Eye,
  EyeOff,
  LoaderCircle,
  LockKeyhole,
  Mail,
} from "lucide-react";
import { SchoolBrandMark } from "@/components/common/SchoolBrandMark.jsx";
import { Button } from "@/components/ui/button.jsx";
import { useLoginForm } from "../hooks/useLoginForm.js";

const bookEmblem = `${import.meta.env.BASE_URL}Antique%20gold%20open-book%20emblem.webp`;
const inputClassName =
  "login-control block w-full border border-input bg-card py-2 pl-[clamp(2.75rem,4.1vw,4.5rem)] text-card-foreground placeholder:text-(--login-field-ink) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const inputIconClassName =
  "pointer-events-none absolute top-1/2 left-[clamp(0.875rem,1.2vw,1.375rem)] size-[clamp(1.125rem,1.5vw,1.75rem)] -translate-y-1/2 text-card-foreground";

/**
 * Sign-in form panel for School ERP users.
 * @param {{ onAuthenticated?: (session: { token: string, user: object }) => void }} props
 */
export function LoginForm({ onAuthenticated, message }) {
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
      className="login-form-panel relative z-10 grid min-w-0 content-center"
    >
      <div className="login-form-content mx-auto w-full">
        <SchoolBrandMark
          className="login-brand mb-6 md:hidden"
          markClassName="login-brand-mark"
        />

        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h1 id="sign-in-title" className="login-sign-in-title">
              Sign in
            </h1>
            <p className="login-form-description mt-2 text-pretty">
              Use the email registered with your school.
            </p>
            {message && <p role="status" className="mt-2 text-sm">{message}</p>}
          </div>
          <img
            className="pointer-events-none hidden h-auto w-1/4 max-w-36 shrink-0 select-none lg:block"
            src={bookEmblem}
            alt=""
            width={1602}
            height={982}
            loading="lazy"
            draggable={false}
          />
        </div>

        <form
          className="login-form-fields grid"
          onSubmit={handleSubmit}
        >
          <div className="grid gap-2">
            <label htmlFor="username" className="login-field-label leading-tight font-bold">
              Email address
            </label>
            <div className="relative">
              <Mail className={inputIconClassName} aria-hidden="true" />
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
          </div>

          <div className="grid gap-2">
            <label htmlFor="password" className="login-field-label leading-tight font-bold">
              Password
            </label>
            <div className="relative">
              <LockKeyhole className={inputIconClassName} aria-hidden="true" />
              <input
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                placeholder="Enter your password"
                required
                className={`${inputClassName} pr-15`}
              />
              <button
                type="button"
                aria-label={passwordAction}
                aria-controls="password"
                onClick={togglePasswordVisibility}
                className="absolute inset-y-0 right-1 my-auto grid size-11 cursor-pointer place-items-center rounded-md text-card-foreground hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-card-foreground lg:right-3"
              >
                <PasswordIcon
                  className="size-[clamp(1.125rem,1.5vw,1.75rem)]"
                  aria-hidden="true"
                />
              </button>
            </div>
          </div>

          <Button
            type="submit"
            disabled={isSubmitting}
            className="login-submit mt-1.5 w-full gap-[clamp(0.75rem,1.1vw,1.25rem)] font-bold hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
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
                className="size-[clamp(1.25rem,1.7vw,1.875rem)]"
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

        <details className="login-form-help group">
          <summary className="login-help-summary flex min-h-[clamp(2.75rem,2.85vw,3.125rem)] cursor-pointer list-none items-center gap-[clamp(0.75rem,1vw,1.125rem)] rounded-md font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
            <CircleHelp
              className="size-[clamp(1.25rem,1.6vw,1.75rem)] shrink-0"
              aria-hidden="true"
            />
            Need help signing in?
            <ChevronDown
              className="ml-auto size-[clamp(1.125rem,1.5vw,1.75rem)] shrink-0 group-open:rotate-180"
              aria-hidden="true"
            />
          </summary>
          <p className="pb-2 pl-[clamp(2rem,2.6vw,2.875rem)] text-base text-muted-foreground">
            <a className="underline" href={`${import.meta.env.BASE_URL}forgot-password`}>Reset your password</a> or contact your school administrator for help accessing your account.
          </p>
        </details>
      </div>
    </section>
  );
}
