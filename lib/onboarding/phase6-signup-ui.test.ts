import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

describe("Phase 6 signup and onboarding UI", () => {
  it("uses a 3-step Industry → Account → Workspace progress", () => {
    const progress = read("components/auth/signup/SignupProgress.tsx");
    expect(progress).toContain('label: "Industry"');
    expect(progress).toContain('label: "Account"');
    expect(progress).toContain('label: "Workspace"');
    expect(progress).not.toContain('label: "Email"');
    expect(read("stores/auth-store.ts")).toContain(
      "export type SignupWizardStep = 1 | 2 | 3"
    );
  });

  it("presents Create and Join workspace options only", () => {
    const workspace = read("components/auth/signup/WorkspaceStep.tsx");
    expect(workspace).toContain("Create an organization");
    expect(workspace).toContain("Join an existing organization");
    expect(workspace).toContain("Search organizations");
    expect(workspace).toContain("/api/onboarding/discover-search");
    expect(workspace).not.toContain("Request a company organization");
  });

  it("account step accepts personal and business email without domain assignment", () => {
    const account = read("components/auth/signup/AccountSetupStep.tsx");
    expect(account).toContain("Personal and business email");
    expect(account).toContain("never used to auto-assign");
    expect(account).toContain("US licence number");
    expect(account).toContain("US state");
  });

  it("wires create-workspace and join invitation entry points", () => {
    expect(read("app/dashboard/create-workspace/page.tsx")).toContain(
      "CreateWorkspacePanel"
    );
    const join = read("components/dashboard/JoinOrganizationPanel.tsx");
    expect(join).toContain("/dashboard/create-workspace");
    expect(join).toContain("I have an invitation token");
    expect(join).toContain("useInfiniteQuery");
  });

  it("pending approval explains admin review and withdraw actions", () => {
    const pending = read("components/dashboard/PendingMembershipPanel.tsx");
    expect(pending).toContain("Your request has been sent");
    expect(pending).toContain("Withdraw request");
    expect(pending).toContain("Return to organization selection");
  });

  it("dashboard guides org-less users and empty personal workspaces", () => {
    const home = read("components/dashboard/DashboardHome.tsx");
    expect(home).toContain("Create an organization");
    expect(home).toContain("Join an existing organization");
    expect(home).toContain("Add your first customer");
    expect(home).toContain("Create your first campaign");
  });

  it("members admin page is owner/admin gated", () => {
    const page = read("app/dashboard/members/page.tsx");
    expect(page).toContain("canModerate");
    expect(page).toContain("Team & invitations");
  });
});
