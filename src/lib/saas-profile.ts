import { z } from "zod";

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a 6-digit hex colour like #4F46E5");

export const SaaSProfileSchema = z.object({
  name: z.string().min(1).max(80),
  tagline: z.string().min(1).max(160),
  description: z.string().min(10).max(2000),
  targetAudience: z.string().min(3).max(500),
  painPoints: z.array(z.string().min(3).max(300)).min(1).max(12),
  features: z.array(z.string().min(3).max(300)).min(1).max(12),
  toneOfVoice: z.string().min(3).max(300),
  brandColors: z.object({ primary: hex, secondary: hex, accent: hex }),
  ctaUrl: z.string().url(),
  /** Optional public contact email, shown on /contact. No fake address is ever invented:
   *  when unset, the Contact page says so and points at the profile settings. */
  contactEmail: z.string().email().optional(),
});
export type SaaSProfile = z.infer<typeof SaaSProfileSchema>;

/** Contact email for the Contact page: the SaaS profile wins, then the
 *  optional CONTACT_EMAIL env var. Returns undefined when neither is set. */
export function resolveContactEmail(profile: SaaSProfile): string | undefined {
  return profile.contactEmail ?? process.env.CONTACT_EMAIL ?? undefined;
}

export const DEFAULT_PROFILE: SaaSProfile = {
  name: "AcmeFlow",
  tagline: "Client onboarding without the spreadsheet chase",
  description:
    "AcmeFlow helps small agencies collect client documents, approvals and payments in one tracked workspace, replacing scattered email threads and manual follow-ups.",
  targetAudience: "Owners and operations leads at small agencies and consultancies",
  painPoints: [
    "Chasing clients for documents over email",
    "Not knowing which onboarding step is stuck, or with whom",
    "Re-typing the same client details into three tools",
  ],
  features: [
    "One client portal link for documents, approvals and payment",
    "Automatic reminders when a step stalls",
    "A live board showing every client and their current step",
  ],
  toneOfVoice: "Plain-spoken, practical, lightly dry. No hype, no buzzwords, specific examples over claims.",
  brandColors: { primary: "#111827", secondary: "#4F46E5", accent: "#F59E0B" },
  ctaUrl: "https://example.com",
};

export function parseProfile(input: unknown): SaaSProfile {
  return SaaSProfileSchema.parse(input);
}
