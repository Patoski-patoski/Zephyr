/**
 * Program IDL in camelCase format in order to be used in JS/TS.
 *
 * Note that this is only a type helper and is not the actual IDL. The original
<<<<<<< HEAD
 * IDL can be found at `smart_contract/target/idl/zephyr.json`.
=======
 * IDL can be found at `target/idl/zephyr.json`.
>>>>>>> cd445ef29766da3084a0e8c4a686bbf3e4c0ee4c
 */
export type Zephyr = {
  "address": "6LbfrvjpwjUgSuEVokiRjACphViTcXgys17MUu7v7zc3",
  "metadata": {
    "name": "zephyr",
    "version": "0.1.0",
    "spec": "0.1.0",
    "description": "Created with Anchor"
  },
  "instructions": [
    {
      "name": "deposit",
      "docs": [
        "Deposit funds into vault"
      ],
      "discriminator": [
        242,
        35,
        198,
        137,
        82,
        225,
        242,
        182
      ],
      "accounts": [
        {
          "name": "copier",
          "docs": [
            "The copier who owns the vault (must sign)"
          ],
          "writable": true,
          "signer": true
        },
        {
          "name": "vault",
          "docs": [
            "The vault account to deposit into"
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "copier"
              },
              {
                "kind": "account",
                "path": "vault.master",
                "account": "vault"
              }
            ]
          }
        },
        {
          "name": "systemProgram",
          "docs": [
            "System program for SOL transfers"
          ],
          "address": "11111111111111111111111111111111"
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
      "name": "initializeVault",
      "docs": [
        "Initialize a new copy trading vault"
      ],
      "discriminator": [
        48,
        191,
        163,
        44,
        71,
        129,
        63,
        164
      ],
      "accounts": [
        {
          "name": "copier",
          "docs": [
            "The copier creating the vault"
          ],
          "writable": true,
          "signer": true
        },
        {
          "name": "master",
          "docs": [
            "The master trader to copy (doesn't need to sign)"
          ]
        },
        {
          "name": "vault",
          "docs": [
            "The vault PDA account to create"
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "copier"
              },
              {
                "kind": "account",
                "path": "master"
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
          "name": "bump",
          "type": "u8"
        },
        {
          "name": "riskParams",
          "type": {
            "defined": {
              "name": "riskParams"
            }
          }
        }
      ]
    },
    {
      "name": "withdraw",
      "docs": [
        "Withdraw SOL from vault"
      ],
      "discriminator": [
        183,
        18,
        70,
        156,
        148,
        109,
        161,
        34
      ],
      "accounts": [
        {
          "name": "copier",
          "docs": [
            "The copier who owns the vault (must sign)"
          ],
          "writable": true,
          "signer": true
        },
        {
          "name": "vault",
          "docs": [
            "The vault account to withdraw from"
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "copier"
              },
              {
                "kind": "account",
                "path": "vault.master",
                "account": "vault"
              }
            ]
          }
        },
        {
          "name": "systemProgram",
          "docs": [
            "System program (required for account validation)"
          ],
          "address": "11111111111111111111111111111111"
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
      "name": "vault",
      "discriminator": [
        211,
        8,
        232,
        43,
        2,
        152,
        117,
        119
      ]
    }
  ],
  "errors": [
    {
      "code": 6000,
      "name": "invalidRiskParams",
      "msg": "Invalid risk parameters provided"
    },
    {
      "code": 6001,
      "name": "vaultPaused",
      "msg": "vault is currently paused"
    },
    {
      "code": 6002,
      "name": "tradeSizeExceeded",
      "msg": "Trade size exceeds maximum allowed"
    },
    {
      "code": 6003,
      "name": "maxLossExceeded",
      "msg": "Maximum loss limit exceeded"
    },
    {
      "code": 6004,
      "name": "maxDrawdownExceeded",
      "msg": "Maximum drawdown exceeded"
    },
    {
      "code": 6005,
      "name": "insufficientBalance",
      "msg": "Insufficient balance for withdrawal"
    },
    {
      "code": 6006,
      "name": "mathOverflow",
      "msg": "Arithemetic overflow"
    },
    {
      "code": 6007,
      "name": "unauthorizedAccess",
      "msg": "unauthorized access - you do not own this vault"
    },
    {
      "code": 6008,
      "name": "invalidAmount",
      "msg": "invalid amount p must be greate than 0"
    }
  ],
  "types": [
    {
      "name": "riskParams",
      "docs": [
        "Risk management parameters (set by copier)"
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "maxLossPct",
            "docs": [
              "Maximum loss as percentage (e.g., 20 = 20%)"
            ],
            "type": "u8"
          },
          {
            "name": "maxTradeSizePct",
            "docs": [
              "Maximum trade size as percentage (e.g., 10 = 10%)"
            ],
            "type": "u8"
          },
          {
            "name": "maxDrawdownPct",
            "docs": [
              "Maximum drawdown percentage"
            ],
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "vault",
      "docs": [
        "Represents a copy trading vault.",
        "Each vault is a 1:1 relationship between a copier and master trader"
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "copier",
            "docs": [
              "The copier who owns this vault"
            ],
            "type": "pubkey"
          },
          {
            "name": "master",
            "docs": [
              "The master trader being copied"
            ],
            "type": "pubkey"
          },
          {
            "name": "balance",
            "docs": [
              "Current balance (in lamports for SOL, or token amount)"
            ],
            "type": "u64"
          },
          {
            "name": "totalDeposited",
            "docs": [
              "Total amount deposited (for PnL calculation)"
            ],
            "type": "u64"
          },
          {
            "name": "riskParams",
            "docs": [
              "Risk management parameters"
            ],
            "type": {
              "defined": {
                "name": "riskParams"
              }
            }
          },
          {
            "name": "stats",
            "docs": [
              "Perfromance tracking"
            ],
            "type": {
              "defined": {
                "name": "vaultStats"
              }
            }
          },
          {
            "name": "isPaused",
            "docs": [
              "Vault status"
            ],
            "type": "bool"
          },
          {
            "name": "bump",
            "docs": [
              "Bump seed for PDA derivation"
            ],
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "vaultStats",
      "docs": [
        "Vault performance statistics"
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "peakBalance",
            "docs": [
              "highest balance reached (for high-water mark)"
            ],
            "type": "u64"
          },
          {
            "name": "totalTrades",
            "docs": [
              "Total number of trades executed"
            ],
            "type": "u32"
          },
          {
            "name": "winningTrades",
            "docs": [
              "number of winning trades"
            ],
            "type": "u32"
          },
          {
            "name": "feesOwed",
            "docs": [
              "accumulated fees owed to master"
            ],
            "type": "u64"
          }
        ]
      }
    }
  ]
};
