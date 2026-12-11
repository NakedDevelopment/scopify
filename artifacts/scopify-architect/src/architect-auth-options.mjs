import { createElement } from "react";

/**
 * Architect sign-in and sign-up keep both options.
 * Google is not detected or preferred over email. Clerk's "Development mode"
 * badge is the dev-instance label and is not rendered here; it goes away only
 * when a production Clerk instance is used (blocked, not part of this package).
 */
export const ARCHITECT_AUTH_OPTIONS = [
  { id: "oauth_google", label: "Continue with Google", kind: "google" },
  { id: "email", label: "Email address", kind: "email" },
];

export function architectAuthOptionIds() {
  return ARCHITECT_AUTH_OPTIONS.map((option) => option.id);
}

export function architectAuthOptionsReady() {
  const ids = architectAuthOptionIds();
  return ids.includes("oauth_google") && ids.includes("email") && ids.length === 2;
}

/** Presentational stand-in. Clerk's prebuilt card mounts only with a publishable key. */
export function ArchitectAuthOptions({ mode }) {
  if (mode !== "sign-in" && mode !== "sign-up") {
    throw new Error("Architect auth mode must be sign-in or sign-up");
  }
  if (!architectAuthOptionsReady()) {
    throw new Error("Architect sign-in must keep Continue with Google and the email option");
  }
  return createElement(
    "div",
    {
      "data-testid": `architect-${mode}-options`,
      "data-auth-mode": mode,
    },
    ARCHITECT_AUTH_OPTIONS.map((option) =>
      option.kind === "google"
        ? createElement(
            "button",
            { key: option.id, type: "button", "data-auth-option": "oauth_google" },
            option.label,
          )
        : createElement(
            "label",
            { key: option.id },
            option.label,
            createElement("input", {
              type: "email",
              name: "emailAddress",
              "data-auth-option": "email",
              autoComplete: "email",
            }),
          ),
    ),
  );
}
