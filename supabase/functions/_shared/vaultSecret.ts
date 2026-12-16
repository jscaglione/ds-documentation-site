export interface RpcErrorLike {
  code?: string;
  message?: string;
}

/**
 * True only when get_service_secret is not in the database yet.
 * Any other error must not fall back to the plaintext column.
 */
export function vaultSecretFunctionMissing(error: RpcErrorLike | null | undefined): boolean {
  if (!error) return false;
  if (error.code === "PGRST202") return true;
  const message = error.message ?? "";
  return /could not find the function/i.test(message) && /get_service_secret/i.test(message);
}
