import { describe, expect, it } from "vitest";
import { vaultSecretFunctionMissing } from "../../../../supabase/functions/_shared/vaultSecret";

describe("vaultSecretFunctionMissing", () => {
  it("treats a missing get_service_secret as not migrated yet", () => {
    expect(vaultSecretFunctionMissing({ code: "PGRST202" })).toBe(true);
    expect(vaultSecretFunctionMissing({
      message: "Could not find the function public.get_service_secret(service_name) in the schema cache",
    })).toBe(true);
  });

  it("does not treat other failures as a reason to read the plaintext column", () => {
    expect(vaultSecretFunctionMissing(null)).toBe(false);
    expect(vaultSecretFunctionMissing(undefined)).toBe(false);
    expect(vaultSecretFunctionMissing({ code: "42501", message: "permission denied" })).toBe(false);
    expect(vaultSecretFunctionMissing({ message: "could not find the function public.other" })).toBe(false);
    expect(vaultSecretFunctionMissing({ message: "get_service_secret failed" })).toBe(false);
  });
});
