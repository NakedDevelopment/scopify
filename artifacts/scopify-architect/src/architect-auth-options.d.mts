import type { ReactElement } from "react";

export const ARCHITECT_AUTH_OPTIONS: readonly {
  id: "oauth_google" | "email";
  label: string;
  kind: "google" | "email";
}[];

export function architectAuthOptionIds(): string[];
export function architectAuthOptionsReady(): boolean;
export function ArchitectAuthOptions(props: { mode: "sign-in" | "sign-up" }): ReactElement;
