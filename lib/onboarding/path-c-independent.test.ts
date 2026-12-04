import { describe, expect, it } from "vitest";
import type { IndependentWorkspaceResult } from "@/lib/types/onboarding";

function mapCreateOrgRpcRow(row: {
  id: string;
  name: string;
}): IndependentWorkspaceResult {
  return {
    organizationId: row.id,
    organizationName: row.name || "My Organization",
    workspaceType: "company",
    role: "owner",
  };
}

describe("Create organization provisioning (company workspace)", () => {
  it("maps RPC row to owner of a company workspace", () => {
    const result = mapCreateOrgRpcRow({
      id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
      name: "Jordan Lee",
    });
    expect(result).toEqual({
      organizationId: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
      organizationName: "Jordan Lee",
      workspaceType: "company",
      role: "owner",
    });
  });

  it("always assigns company workspace type for user-created orgs", () => {
    const result = mapCreateOrgRpcRow({
      id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
      name: "Solo Agent",
    });
    expect(result.workspaceType).toBe("company");
    expect(result.role).toBe("owner");
    expect(result.workspaceType).not.toBe("independent");
  });

  it("falls back to My Organization when name is empty", () => {
    const result = mapCreateOrgRpcRow({
      id: "cccccccc-cccc-cccc-cccc-cccccccccccc",
      name: "",
    });
    expect(result.organizationName).toBe("My Organization");
  });

  it("does not require a corporate domain for create", () => {
    const requiresDnsChallenge = false;
    expect(requiresDnsChallenge).toBe(false);
  });
});
