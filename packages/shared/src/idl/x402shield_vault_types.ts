/**
 * Program IDL in camelCase format in order to be used in JS/TS.
 *
 * Note that this is only a type helper and is not the actual IDL. The original
 * IDL can be found at `target/idl/x402shield_vault.json`.
 */
export type X402shieldVault = {
  "address": "8nfon4oqQ1EfKV8oGqTfyHRvQuuMQEBB6XdoDjoaoL1p",
  "metadata": {
    "name": "x402shieldVault",
    "version": "0.1.0",
    "spec": "0.1.0",
    "description": "x402Shield Mobile On-Chain Policy Engine & SPL Delegate Vault"
  },
  "instructions": [
    {
      "name": "approveOverride",
      "discriminator": [
        41,
        2,
        181,
        184,
        119,
        133,
        62,
        52
      ],
      "accounts": [
        {
          "name": "owner",
          "signer": true,
          "relations": [
            "policyVault"
          ]
        },
        {
          "name": "policyVault",
          "writable": true
        },
        {
          "name": "sessionKey",
          "writable": true
        },
        {
          "name": "escalationRequest",
          "writable": true
        },
        {
          "name": "vaultTokenAccount",
          "writable": true,
          "relations": [
            "policyVault"
          ]
        },
        {
          "name": "agentTokenAccount",
          "writable": true
        },
        {
          "name": "mint",
          "relations": [
            "policyVault"
          ]
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": []
    },
    {
      "name": "depositUsdc",
      "discriminator": [
        184,
        148,
        250,
        169,
        224,
        213,
        34,
        126
      ],
      "accounts": [
        {
          "name": "owner",
          "signer": true,
          "relations": [
            "policyVault"
          ]
        },
        {
          "name": "policyVault"
        },
        {
          "name": "userTokenAccount",
          "writable": true
        },
        {
          "name": "vaultTokenAccount",
          "writable": true,
          "relations": [
            "policyVault"
          ]
        },
        {
          "name": "mint",
          "relations": [
            "policyVault"
          ]
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": [
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    },
    {
      "name": "dripExact",
      "discriminator": [
        162,
        242,
        215,
        32,
        209,
        206,
        56,
        198
      ],
      "accounts": [
        {
          "name": "sessionSigner",
          "signer": true
        },
        {
          "name": "policyVault",
          "writable": true
        },
        {
          "name": "sessionKey",
          "writable": true
        },
        {
          "name": "vaultTokenAccount",
          "writable": true
        },
        {
          "name": "agentTokenAccount",
          "writable": true
        },
        {
          "name": "mint"
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": [
        {
          "name": "amount",
          "type": "u64"
        },
        {
          "name": "payTo",
          "type": "pubkey"
        }
      ]
    },
    {
      "name": "initVault",
      "discriminator": [
        77,
        79,
        85,
        150,
        33,
        217,
        52,
        106
      ],
      "accounts": [
        {
          "name": "owner",
          "writable": true,
          "signer": true
        },
        {
          "name": "policyVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  108,
                  105,
                  99,
                  121,
                  95,
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "owner"
              }
            ]
          }
        },
        {
          "name": "mint"
        },
        {
          "name": "vaultTokenAccount",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "policyVault"
              },
              {
                "kind": "account",
                "path": "tokenProgram"
              },
              {
                "kind": "account",
                "path": "mint"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                140,
                151,
                37,
                143,
                78,
                36,
                137,
                241,
                187,
                61,
                16,
                41,
                20,
                142,
                13,
                131,
                11,
                90,
                19,
                153,
                218,
                255,
                16,
                132,
                4,
                142,
                123,
                216,
                219,
                233,
                248,
                89
              ]
            }
          }
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "associatedTokenProgram",
          "address": "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"
        }
      ],
      "args": [
        {
          "name": "perTxCap",
          "type": "u64"
        },
        {
          "name": "hourlyCap",
          "type": "u64"
        },
        {
          "name": "initialAllowlist",
          "type": {
            "vec": {
              "defined": {
                "name": "merchantEntry"
              }
            }
          }
        }
      ]
    },
    {
      "name": "killSession",
      "discriminator": [
        124,
        236,
        89,
        33,
        231,
        92,
        170,
        240
      ],
      "accounts": [
        {
          "name": "owner",
          "signer": true,
          "relations": [
            "policyVault"
          ]
        },
        {
          "name": "policyVault",
          "writable": true
        },
        {
          "name": "sessionKey",
          "writable": true
        },
        {
          "name": "vaultTokenAccount",
          "writable": true,
          "relations": [
            "policyVault"
          ]
        },
        {
          "name": "agentTokenAccount",
          "writable": true
        },
        {
          "name": "mint",
          "relations": [
            "policyVault"
          ]
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": []
    },
    {
      "name": "registerSession",
      "discriminator": [
        101,
        116,
        106,
        43,
        152,
        189,
        4,
        110
      ],
      "accounts": [
        {
          "name": "owner",
          "writable": true,
          "signer": true,
          "relations": [
            "policyVault"
          ]
        },
        {
          "name": "policyVault",
          "writable": true
        },
        {
          "name": "sessionKey",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  101,
                  115,
                  115,
                  105,
                  111,
                  110,
                  95,
                  107,
                  101,
                  121
                ]
              },
              {
                "kind": "account",
                "path": "policyVault"
              },
              {
                "kind": "arg",
                "path": "sessionPubkey"
              }
            ]
          }
        },
        {
          "name": "agentTokenAccount",
          "docs": [
            "X402SHIELD_PROXY creates and delegates this ATA separately via proxy_fee_payer."
          ]
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "sessionPubkey",
          "type": "pubkey"
        },
        {
          "name": "ttlSeconds",
          "type": "i64"
        }
      ]
    },
    {
      "name": "requestEscalation",
      "discriminator": [
        57,
        29,
        87,
        6,
        173,
        125,
        177,
        185
      ],
      "accounts": [
        {
          "name": "sessionSigner",
          "signer": true
        },
        {
          "name": "proxyFeePayer",
          "writable": true,
          "signer": true
        },
        {
          "name": "policyVault"
        },
        {
          "name": "sessionKey",
          "writable": true
        },
        {
          "name": "escalationRequest",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  115,
                  99,
                  97,
                  108,
                  97,
                  116,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "account",
                "path": "sessionKey"
              },
              {
                "kind": "account",
                "path": "sessionKey.nonce",
                "account": "sessionKey"
              }
            ]
          }
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "amount",
          "type": "u64"
        },
        {
          "name": "payTo",
          "type": "pubkey"
        },
        {
          "name": "reasonCode",
          "type": "u8"
        },
        {
          "name": "v12Exploit",
          "type": "u8"
        }
      ]
    },
    {
      "name": "setSessionPaused",
      "discriminator": [
        43,
        218,
        202,
        52,
        145,
        104,
        111,
        130
      ],
      "accounts": [
        {
          "name": "owner",
          "signer": true,
          "relations": [
            "policyVault"
          ]
        },
        {
          "name": "policyVault"
        },
        {
          "name": "sessionKey",
          "writable": true
        }
      ],
      "args": [
        {
          "name": "paused",
          "type": "bool"
        }
      ]
    },
    {
      "name": "updatePolicy",
      "discriminator": [
        212,
        245,
        246,
        7,
        163,
        151,
        18,
        57
      ],
      "accounts": [
        {
          "name": "owner",
          "signer": true,
          "relations": [
            "policyVault"
          ]
        },
        {
          "name": "policyVault",
          "writable": true
        }
      ],
      "args": [
        {
          "name": "perTxCap",
          "type": "u64"
        },
        {
          "name": "hourlyCap",
          "type": "u64"
        },
        {
          "name": "allowlist",
          "type": {
            "vec": {
              "defined": {
                "name": "merchantEntry"
              }
            }
          }
        }
      ]
    },
    {
      "name": "withdrawUsdc",
      "discriminator": [
        114,
        49,
        72,
        184,
        27,
        156,
        243,
        155
      ],
      "accounts": [
        {
          "name": "owner",
          "signer": true,
          "relations": [
            "policyVault"
          ]
        },
        {
          "name": "policyVault"
        },
        {
          "name": "vaultTokenAccount",
          "writable": true,
          "relations": [
            "policyVault"
          ]
        },
        {
          "name": "userTokenAccount",
          "writable": true
        },
        {
          "name": "mint",
          "relations": [
            "policyVault"
          ]
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": [
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    }
  ],
  "accounts": [
    {
      "name": "escalationRequest",
      "discriminator": [
        50,
        213,
        151,
        75,
        181,
        186,
        167,
        149
      ]
    },
    {
      "name": "policyVault",
      "discriminator": [
        180,
        22,
        67,
        48,
        87,
        214,
        158,
        120
      ]
    },
    {
      "name": "sessionKey",
      "discriminator": [
        93,
        186,
        163,
        139,
        160,
        255,
        81,
        112
      ]
    }
  ],
  "events": [
    {
      "name": "dripExecuted",
      "discriminator": [
        59,
        217,
        122,
        111,
        168,
        110,
        70,
        25
      ]
    },
    {
      "name": "escalationRequested",
      "discriminator": [
        98,
        133,
        110,
        10,
        160,
        83,
        74,
        76
      ]
    },
    {
      "name": "overrideApproved",
      "discriminator": [
        173,
        131,
        53,
        85,
        191,
        81,
        150,
        221
      ]
    },
    {
      "name": "policyUpdated",
      "discriminator": [
        225,
        112,
        112,
        67,
        95,
        236,
        245,
        161
      ]
    },
    {
      "name": "sessionKilled",
      "discriminator": [
        15,
        226,
        9,
        65,
        65,
        112,
        114,
        135
      ]
    },
    {
      "name": "sessionPauseToggled",
      "discriminator": [
        113,
        137,
        69,
        37,
        107,
        172,
        48,
        213
      ]
    },
    {
      "name": "sessionRegistered",
      "discriminator": [
        96,
        160,
        74,
        170,
        217,
        214,
        115,
        55
      ]
    },
    {
      "name": "vaultDeposited",
      "discriminator": [
        59,
        62,
        43,
        200,
        220,
        104,
        100,
        67
      ]
    },
    {
      "name": "vaultInitialized",
      "discriminator": [
        180,
        43,
        207,
        2,
        18,
        71,
        3,
        75
      ]
    },
    {
      "name": "vaultWithdrawn",
      "discriminator": [
        238,
        9,
        219,
        172,
        188,
        77,
        72,
        104
      ]
    }
  ],
  "errors": [
    {
      "code": 6000,
      "name": "sessionRevoked",
      "msg": "Session key has been permanently revoked or is not the active vault session"
    },
    {
      "code": 6001,
      "name": "sessionPaused",
      "msg": "Session key is currently paused by the vault owner"
    },
    {
      "code": 6002,
      "name": "sessionExpired",
      "msg": "Session key has expired"
    },
    {
      "code": 6003,
      "name": "invalidAmount",
      "msg": "Amount must be greater than zero"
    },
    {
      "code": 6004,
      "name": "missingOrInsufficientDelegate",
      "msg": "Agent token account is missing PolicyVault SPL delegate or has insufficient delegated allowance"
    },
    {
      "code": 6005,
      "name": "agentHasResidualDust",
      "msg": "Agent token account holds residual USDC dust and must be zero before dripping"
    },
    {
      "code": 6006,
      "name": "exceedsPerTxCap",
      "msg": "Requested amount exceeds PolicyVault per-transaction cap"
    },
    {
      "code": 6007,
      "name": "exceedsHourlyCap",
      "msg": "Requested amount exceeds PolicyVault rolling 1-hour velocity cap"
    },
    {
      "code": 6008,
      "name": "merchantNotAllowlisted",
      "msg": "Merchant payTo wallet is not in the PolicyVault allowlist"
    },
    {
      "code": 6009,
      "name": "merchantPaused",
      "msg": "Merchant payTo wallet is currently paused in the PolicyVault allowlist"
    },
    {
      "code": 6010,
      "name": "insufficientVaultBalance",
      "msg": "PolicyVault USDC balance is insufficient for the requested transfer"
    },
    {
      "code": 6011,
      "name": "invalidEscalationParams",
      "msg": "Invalid escalation parameters: reason_code/v12_exploit mismatch or out of range"
    },
    {
      "code": 6012,
      "name": "escalationNotPending",
      "msg": "Escalation request is no longer pending"
    },
    {
      "code": 6013,
      "name": "v12OverrideForbidden",
      "msg": "Override is strictly forbidden for V12 protocol exploits"
    },
    {
      "code": 6014,
      "name": "escalationExpired",
      "msg": "Escalation request exceeded its 195-second on-chain approval window"
    },
    {
      "code": 6015,
      "name": "invalidPolicyParams",
      "msg": "Invalid policy parameters: check caps, allowlist length, default pubkeys, or duplicates"
    },
    {
      "code": 6016,
      "name": "invalidSessionParams",
      "msg": "Invalid session parameters: check session pubkey or positive TTL"
    },
    {
      "code": 6017,
      "name": "activeSessionExists",
      "msg": "An active session already exists on this PolicyVault; kill it before registering a new one"
    },
    {
      "code": 6018,
      "name": "invalidMint",
      "msg": "Invalid USDC mint: expected 6 decimals"
    },
    {
      "code": 6019,
      "name": "invalidTokenAccount",
      "msg": "Token account does not match expected mint, owner, or deterministic ATA"
    },
    {
      "code": 6020,
      "name": "mathOverflow",
      "msg": "Arithmetic overflow"
    }
  ],
  "types": [
    {
      "name": "dripExecuted",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "vault",
            "type": "pubkey"
          },
          {
            "name": "sessionKey",
            "type": "pubkey"
          },
          {
            "name": "amount",
            "type": "u64"
          },
          {
            "name": "payTo",
            "type": "pubkey"
          },
          {
            "name": "hourlySpent",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "escalationRequest",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "vault",
            "type": "pubkey"
          },
          {
            "name": "sessionKey",
            "type": "pubkey"
          },
          {
            "name": "nonce",
            "type": "u64"
          },
          {
            "name": "amount",
            "type": "u64"
          },
          {
            "name": "payTo",
            "type": "pubkey"
          },
          {
            "name": "reasonCode",
            "type": "u8"
          },
          {
            "name": "v12Exploit",
            "type": "u8"
          },
          {
            "name": "status",
            "type": "u8"
          },
          {
            "name": "createdAt",
            "type": "i64"
          },
          {
            "name": "expiresAt",
            "type": "i64"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "escalationRequested",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "vault",
            "type": "pubkey"
          },
          {
            "name": "sessionKey",
            "type": "pubkey"
          },
          {
            "name": "escalation",
            "type": "pubkey"
          },
          {
            "name": "nonce",
            "type": "u64"
          },
          {
            "name": "amount",
            "type": "u64"
          },
          {
            "name": "payTo",
            "type": "pubkey"
          },
          {
            "name": "reasonCode",
            "type": "u8"
          },
          {
            "name": "v12Exploit",
            "type": "u8"
          },
          {
            "name": "expiresAt",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "merchantEntry",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "payTo",
            "type": "pubkey"
          },
          {
            "name": "isEnabled",
            "type": "bool"
          }
        ]
      }
    },
    {
      "name": "overrideApproved",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "vault",
            "type": "pubkey"
          },
          {
            "name": "sessionKey",
            "type": "pubkey"
          },
          {
            "name": "escalation",
            "type": "pubkey"
          },
          {
            "name": "amount",
            "type": "u64"
          },
          {
            "name": "payTo",
            "type": "pubkey"
          }
        ]
      }
    },
    {
      "name": "policyUpdated",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "vault",
            "type": "pubkey"
          },
          {
            "name": "perTxCap",
            "type": "u64"
          },
          {
            "name": "hourlyCap",
            "type": "u64"
          },
          {
            "name": "allowlistLen",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "policyVault",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "mint",
            "type": "pubkey"
          },
          {
            "name": "vaultTokenAccount",
            "type": "pubkey"
          },
          {
            "name": "activeSession",
            "type": "pubkey"
          },
          {
            "name": "perTxCap",
            "type": "u64"
          },
          {
            "name": "hourlyCap",
            "type": "u64"
          },
          {
            "name": "hourlySpent",
            "type": "u64"
          },
          {
            "name": "windowStartTs",
            "type": "i64"
          },
          {
            "name": "sessionCounter",
            "type": "u64"
          },
          {
            "name": "allowlist",
            "type": {
              "array": [
                {
                  "defined": {
                    "name": "merchantEntry"
                  }
                },
                8
              ]
            }
          },
          {
            "name": "allowlistLen",
            "type": "u8"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "sessionKey",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "vault",
            "type": "pubkey"
          },
          {
            "name": "sessionPubkey",
            "type": "pubkey"
          },
          {
            "name": "agentTokenAccount",
            "type": "pubkey"
          },
          {
            "name": "isActive",
            "type": "bool"
          },
          {
            "name": "isPaused",
            "type": "bool"
          },
          {
            "name": "createdAt",
            "type": "i64"
          },
          {
            "name": "expiresAt",
            "type": "i64"
          },
          {
            "name": "killedAt",
            "type": "i64"
          },
          {
            "name": "sweptOnKill",
            "type": "u64"
          },
          {
            "name": "sessionSpent",
            "type": "u64"
          },
          {
            "name": "nonce",
            "type": "u64"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "sessionKilled",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "vault",
            "type": "pubkey"
          },
          {
            "name": "sessionKey",
            "type": "pubkey"
          },
          {
            "name": "sessionPubkey",
            "type": "pubkey"
          },
          {
            "name": "sweptAmount",
            "type": "u64"
          },
          {
            "name": "killedAt",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "sessionPauseToggled",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "vault",
            "type": "pubkey"
          },
          {
            "name": "sessionKey",
            "type": "pubkey"
          },
          {
            "name": "isPaused",
            "type": "bool"
          }
        ]
      }
    },
    {
      "name": "sessionRegistered",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "vault",
            "type": "pubkey"
          },
          {
            "name": "sessionKey",
            "type": "pubkey"
          },
          {
            "name": "sessionPubkey",
            "type": "pubkey"
          },
          {
            "name": "expiresAt",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "vaultDeposited",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "vault",
            "type": "pubkey"
          },
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "amount",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "vaultInitialized",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "vault",
            "type": "pubkey"
          },
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "perTxCap",
            "type": "u64"
          },
          {
            "name": "hourlyCap",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "vaultWithdrawn",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "vault",
            "type": "pubkey"
          },
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "amount",
            "type": "u64"
          }
        ]
      }
    }
  ],
  "constants": [
    {
      "name": "defaultHourlyCap",
      "type": "u64",
      "value": "5000000"
    },
    {
      "name": "defaultPerTxCap",
      "type": "u64",
      "value": "500000"
    },
    {
      "name": "devnetUsdcMintStr",
      "type": "string",
      "value": "\"4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU\""
    },
    {
      "name": "escalationSeed",
      "type": "bytes",
      "value": "[101, 115, 99, 97, 108, 97, 116, 105, 111, 110]"
    },
    {
      "name": "escalationTtlSeconds",
      "type": "i64",
      "value": "195"
    },
    {
      "name": "maxAllowlistSlots",
      "type": "u8",
      "value": "8"
    },
    {
      "name": "policyVaultSeed",
      "type": "bytes",
      "value": "[112, 111, 108, 105, 99, 121, 95, 118, 97, 117, 108, 116]"
    },
    {
      "name": "sessionKeySeed",
      "type": "bytes",
      "value": "[115, 101, 115, 115, 105, 111, 110, 95, 107, 101, 121]"
    },
    {
      "name": "usdcDecimals",
      "type": "u8",
      "value": "6"
    },
    {
      "name": "windowSeconds",
      "type": "i64",
      "value": "3600"
    }
  ]
};
