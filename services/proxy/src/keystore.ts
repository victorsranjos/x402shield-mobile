import fs from "node:fs";
import path from "node:path";
import bs58 from "bs58";
import { Keypair } from "@solana/web3.js";

/**
 * Ephemeral session keypair keystore retained solely inside X402SHIELD_PROXY.
 * Private keys are never returned over HTTP or sent to UNTRUSTED_AGENT_RUNTIME / MOBILE_MWA_SIGNER.
 */
export class SessionKeystore {
  private readonly keypairs = new Map<string, Keypair>();
  private readonly filePath: string | null;

  constructor(filePath?: string | null) {
    this.filePath = filePath === undefined ? ".x402shield-keystore.json" : filePath;
    if (this.filePath) {
      this.loadFromDisk();
    }
  }

  private loadFromDisk(): void {
    if (!this.filePath || !fs.existsSync(this.filePath)) {
      return;
    }
    try {
      const raw = fs.readFileSync(this.filePath, "utf8");
      const parsed = JSON.parse(raw) as Record<string, string>;
      for (const [pubkey, secretBase58] of Object.entries(parsed)) {
        if (typeof secretBase58 === "string" && secretBase58.length > 0) {
          const kp = Keypair.fromSecretKey(bs58.decode(secretBase58));
          if (kp.publicKey.toBase58() === pubkey) {
            this.keypairs.set(pubkey, kp);
          }
        }
      }
    } catch {
      // Ignore corrupt/unreadable keystore during startup
    }
  }

  private persistToDisk(): void {
    if (!this.filePath) {
      return;
    }
    const dir = path.dirname(this.filePath);
    if (dir && dir !== ".") {
      fs.mkdirSync(dir, { recursive: true });
    }
    const serialized: Record<string, string> = {};
    for (const [pubkey, kp] of this.keypairs.entries()) {
      serialized[pubkey] = bs58.encode(kp.secretKey);
    }
    fs.writeFileSync(this.filePath, JSON.stringify(serialized, null, 2), {
      encoding: "utf8",
      mode: 0o600,
    });
    try {
      fs.chmodSync(this.filePath, 0o600);
    } catch {
      // Ignore chmod errors on non-POSIX filesystems
    }
  }

  createSessionKeypair(): { sessionPubkey: string } {
    const kp = Keypair.generate();
    const sessionPubkey = kp.publicKey.toBase58();
    this.keypairs.set(sessionPubkey, kp);
    this.persistToDisk();
    return { sessionPubkey };
  }

  importKeypair(kp: Keypair): { sessionPubkey: string } {
    const sessionPubkey = kp.publicKey.toBase58();
    this.keypairs.set(sessionPubkey, kp);
    this.persistToDisk();
    return { sessionPubkey };
  }

  getKeypair(sessionPubkey: string): Keypair | undefined {
    return this.keypairs.get(sessionPubkey);
  }

  hasSession(sessionPubkey: string): boolean {
    return this.keypairs.has(sessionPubkey);
  }

  listSessionPubkeys(): string[] {
    return Array.from(this.keypairs.keys());
  }
}
