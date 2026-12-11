import { useState } from "react";
import { signIn } from "@/api/auth.api.js";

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
    const email = String(formData.get("username") || "").trim();
    const password = String(formData.get("password") || "");

    setStatus("");
    setIsSubmitting(true);
    try {
      const session = await signIn({ email, password });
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
