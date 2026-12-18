import { useState } from "react";
import { signIn } from "@/api/auth.api.js";
import { loginSchema } from "../schemas/authSchemas.js";

/**
 * Manage sign-in form state, password visibility, and API submission.
 * @param {{ onSuccess?: (session: { token: string, user: object }) => void }} [options]
 */
export function useLoginForm({ onSuccess } = {}) {
  const [showPassword, setShowPassword] = useState(false);
  const [status, setStatus] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const togglePasswordVisibility = () => {
    setShowPassword((visible) => !visible);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const parsed = loginSchema.safeParse({
      email: String(formData.get("username") || ""),
      password: String(formData.get("password") || ""),
    });
    if (!parsed.success) {
      setStatus(parsed.error.issues[0]?.message || "Enter a valid email and password.");
      return;
    }

    setStatus("");
    setIsSubmitting(true);
    try {
      const session = await signIn(parsed.data);
      onSuccess?.(session);
    } catch (error) {
      setStatus(error.message || "Sign-in failed. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return {
    showPassword,
    status,
    isSubmitting,
    togglePasswordVisibility,
    handleSubmit,
  };
}
