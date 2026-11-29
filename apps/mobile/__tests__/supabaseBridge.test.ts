import { createClient } from "@supabase/supabase-js";
import { TEST_VAULT_PDA } from "./testMocks";

jest.mock("@supabase/supabase-js", () => ({
  createClient: jest.fn(() => ({
    from: jest.fn(),
    channel: jest.fn(),
    removeChannel: jest.fn(),
  })),
}));

jest.mock("../src/services/config", () => ({
  APP_CONFIG: {
    solanaRpcUrl: "https://api.devnet.solana.com",
    solanaWsUrl: "wss://api.devnet.solana.com",
    vaultProgramId: "8nfon4oqQ1EfKV8oGqTfyHRvQuuMQEBB6XdoDjoaoL1p",
    supabaseUrl: "https://example.supabase.co",
    supabaseAnonKey: "anon-key-test",
    defaultProxyUrl: "http://10.0.2.2:8787",
  },
}));

import {
  getSupabaseClient,
  resetSupabaseClient,
} from "../src/services/supabaseBridge";

const mockedCreateClient = createClient as jest.MockedFunction<typeof createClient>;

describe("supabaseBridge RLS scoping", () => {
  beforeEach(() => {
    resetSupabaseClient();
    mockedCreateClient.mockClear();
  });

  it("attaches x-vault-pda header for anon RLS and rotates client if vaultPda changes", () => {
    const c1 = getSupabaseClient(TEST_VAULT_PDA);
    expect(c1).toBeTruthy();
    expect(mockedCreateClient).toHaveBeenCalledWith(
      "https://example.supabase.co",
      "anon-key-test",
      expect.objectContaining({
        global: {
          headers: {
            "x-vault-pda": TEST_VAULT_PDA,
          },
        },
      })
    );

    // Same vaultPda reuses cached client
    getSupabaseClient(TEST_VAULT_PDA);
    expect(mockedCreateClient).toHaveBeenCalledTimes(1);

    // Different vaultPda rotates client with new x-vault-pda header
    const otherVault = "CK2dZZgmyZ1sTp7LPCDu7jDitLpwPrNEqNtUstHhS89n";
    getSupabaseClient(otherVault);
    expect(mockedCreateClient).toHaveBeenCalledTimes(2);
    expect(mockedCreateClient).toHaveBeenLastCalledWith(
      "https://example.supabase.co",
      "anon-key-test",
      expect.objectContaining({
        global: {
          headers: {
            "x-vault-pda": otherVault,
          },
        },
      })
    );
  });
});
