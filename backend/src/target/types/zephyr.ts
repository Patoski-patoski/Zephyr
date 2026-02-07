/**
 * Program IDL in camelCase format in order to be used in JS/TS.
 *
 * Note that this is only a type helper and is not the actual IDL. The original
 * IDL can be found at `smart_contract/target/idl/zephyr.json`.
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
      "name": "call_trade",
      "docs": [
        "Master trader calls a trade through their Master Execution Vault",
        "This is the ONLY way to execute trades that copiers will mirror"
      ],
      "discriminator": [
        165,
        255,
        131,
        157,
        11,
        192,
        156,
        200
      ],
      "accounts": [
        {
          "name": "master",
          "docs": [
            "The master trader (must sign to authorize trade)"
          ],
          "writable": true,
          "signer": true
        },
        {
          "name": "master_vault",
          "docs": [
            "The Master Execution Vault that will execute the trade"
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  115,
                  116,
                  101,
                  114,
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
                "path": "master"
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "trade_params",
          "type": {
            "defined": {
              "name": "TradeParams"
            }
          }
        }
      ]
    },
    {
      "name": "deposit",
      "docs": [
        "Deposit funds into copier vault"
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
                "path": "vault.master_vault",
                "account": "CopierVault"
              }
            ]
          }
        },
        {
          "name": "system_program",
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
      "name": "initialize_copier_vault",
      "docs": [
        "Initialize copier vault linked to a Master Execution Vault"
      ],
      "discriminator": [
        253,
        2,
        205,
        24,
        242,
        143,
        154,
        232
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
          "name": "master_wallet"
        },
        {
          "name": "master_vault",
          "docs": [
            "The Master Execution Vault to copy from",
            "CRITICAL: We link to the vault PDA, NOT the master wallet"
          ],
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  115,
                  116,
                  101,
                  114,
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
                "path": "master_wallet"
              }
            ]
          }
        },
        {
          "name": "copier_vault",
          "docs": [
            "The copier vault PDA account to create",
            "Derived from: [\"copier_vault\", master_vault]"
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
                "path": "master_vault"
              }
            ]
          }
        },
        {
          "name": "system_program",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "risk_params",
          "type": {
            "defined": {
              "name": "RiskParams"
            }
          }
        }
      ]
    },
    {
      "name": "initialize_master_vault",
      "docs": [
        "Initialize a Master Execution Vault for a master trader",
        "This is the ONLY way masters can exceute copy-triggering trades"
      ],
      "discriminator": [
        196,
        143,
        125,
        69,
        39,
        128,
        211,
        78
      ],
      "accounts": [
        {
          "name": "master",
          "docs": [
            "The master trader creating their execution vault"
          ],
          "writable": true,
          "signer": true
        },
        {
          "name": "master_vault",
          "docs": [
            "The aster Execution Vault PDA to create",
            "Derived from: [\"master_vault\", master.key()]"
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  115,
                  116,
                  101,
                  114,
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
                "path": "master"
              }
            ]
          }
        },
        {
          "name": "system_program",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "fee_config",
          "type": {
            "defined": {
              "name": "FeeConfig"
            }
          }
        }
      ]
    },
    {
      "name": "withdraw",
      "docs": [
        "Withdraw SOL from copier vault"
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
                "path": "vault.master_vault",
                "account": "CopierVault"
              }
            ]
          }
        },
        {
          "name": "system_program",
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
      "name": "CopierVault",
      "discriminator": [
        65,
        222,
        118,
        10,
        91,
        225,
        46,
        127
      ]
    },
    {
      "name": "MasterExecutionVault",
      "discriminator": [
        155,
        50,
        126,
        91,
        210,
        175,
        31,
        2
      ]
    }
  ],
  "events": [
    {
      "name": "TradeExecutedEvent",
      "discriminator": [
        177,
        28,
        68,
        220,
        129,
        3,
        100,
        52
      ]
    }
  ],
  "errors": [
    {
      "code": 6000,
      "name": "InvalidRiskParams",
      "msg": "Invalid risk parameters provided"
    },
    {
      "code": 6001,
      "name": "VaultPaused",
      "msg": "Vault is currently paused"
    },
    {
      "code": 6002,
      "name": "TradeSizeExceeded",
      "msg": "Trade size exceeds maximum allowed"
    },
    {
      "code": 6003,
      "name": "MaxLossExceeded",
      "msg": "Maximum loss limit exceeded"
    },
    {
      "code": 6004,
      "name": "MaxDrawdownExceeded",
      "msg": "Maximum drawdown exceeded"
    },
    {
      "code": 6005,
      "name": "InsufficientBalance",
      "msg": "Insufficient balance for withdrawal"
    },
    {
      "code": 6006,
      "name": "MathOverflow",
      "msg": "Arithmetic overflow"
    },
    {
      "code": 6007,
      "name": "UnauthorizedAccess",
      "msg": "Unauthorized access - you do not own this vault"
    },
    {
      "code": 6008,
      "name": "InvalidAmount",
      "msg": "Invalid amount - must be greater than 0"
    },
    {
      "code": 6009,
      "name": "InvalidFeeConfig",
      "msg": "Invalid fee configuration - exceeds maximum allowed"
    },
    {
      "code": 6010,
      "name": "MasterVaultPaused",
      "msg": "Master vault is paused"
    },
    {
      "code": 6011,
      "name": "UnauthorizedMaster",
      "msg": "Unauthorized - you are not the master of this vault"
    },
    {
      "code": 6012,
      "name": "InvalidTradeAmount",
      "msg": "Invalid trade amount"
    },
    {
      "code": 6013,
      "name": "InvalidTokenPair",
      "msg": "Invalid token pair - tokens cannot be the same"
    },
    {
      "code": 6014,
      "name": "MasterVaultNotFound",
      "msg": "Master Execution Vault not found"
    },
    {
      "code": 6015,
      "name": "TradeFromWalletNotAllowed",
      "msg": "Cannot execute trade from wallet - must use Master Execution Vault"
    }
  ],
  "types": [
    {
      "name": "CopierVault",
      "docs": [
        "Represents a copier's vault.",
        "CRITICAL: Links to Master Execution vault PDA. not master wallet"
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
            "name": "master_vault",
            "docs": [
              "CRITICAL: Master execution Vault PDA (Not master wallet)",
              "This ensures copiers only mirror vault-executed trades"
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
            "name": "total_deposited",
            "docs": [
              "Total amount deposited (for PnL calculation)"
            ],
            "type": "u64"
          },
          {
            "name": "risk_params",
            "docs": [
              "Risk management parameters"
            ],
            "type": {
              "defined": {
                "name": "RiskParams"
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
                "name": "VaultStats"
              }
            }
          },
          {
            "name": "is_paused",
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
      "name": "FeeConfig",
      "docs": [
        "Fee configuration for the master vault"
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "success_fee_percent",
            "type": "u16"
          },
          {
            "name": "volume_fee_percent",
            "type": "u16"
          }
        ]
      }
    },
    {
      "name": "MasterExecutionVault",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "master_wallet",
            "docs": [
              "The master trader who owns this vault"
            ],
            "type": "pubkey"
          },
          {
            "name": "success_fe_percent",
            "type": "u16"
          },
          {
            "name": "volume_fee_percent",
            "type": "u16"
          },
          {
            "name": "total_volume",
            "type": "u64"
          },
          {
            "name": "total_fees_earned",
            "type": "u64"
          },
          {
            "name": "total_trades",
            "type": "u32"
          },
          {
            "name": "is_paused",
            "docs": [
              "Vault status"
            ],
            "type": "bool"
          },
          {
            "name": "bump",
            "docs": [
              "PDA bump seed"
            ],
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "RiskParams",
      "docs": [
        "Risk management parameters (set by copier)"
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "max_loss_pct",
            "docs": [
              "Maximum loss as percentage (e.g., 20 = 20%)"
            ],
            "type": "u8"
          },
          {
            "name": "max_trade_size_pct",
            "docs": [
              "Maximum trade size as percentage (e.g., 10 = 10%)"
            ],
            "type": "u8"
          },
          {
            "name": "max_drawdown_pct",
            "docs": [
              "Maximum drawdown percentage"
            ],
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "TradeExecutedEvent",
      "docs": [
        "Event emitted when master execute a trade",
        "copier listen to this event to mirror trades"
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "master_vault",
            "type": "pubkey"
          },
          {
            "name": "master_wallet",
            "type": "pubkey"
          },
          {
            "name": "token_in",
            "type": "pubkey"
          },
          {
            "name": "token_out",
            "type": "pubkey"
          },
          {
            "name": "amount_in",
            "type": "u64"
          },
          {
            "name": "min_amount_out",
            "type": "u64"
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "TradeParams",
      "docs": [
        "Trade parameters"
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "token_in",
            "type": "pubkey"
          },
          {
            "name": "token_out",
            "type": "pubkey"
          },
          {
            "name": "amount_in",
            "type": "u64"
          },
          {
            "name": "min_amount_out",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "VaultStats",
      "docs": [
        "Vault performance statistics"
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "peak_balance",
            "docs": [
              "Highest balance reached (for high-water mark)"
            ],
            "type": "u64"
          },
          {
            "name": "total_trades",
            "docs": [
              "Total number of trades executed"
            ],
            "type": "u32"
          },
          {
            "name": "winning_trades",
            "docs": [
              "number of winning trades"
            ],
            "type": "u32"
          },
          {
            "name": "fees_owed",
            "docs": [
              "accumulated fees owed to master"
            ],
            "type": "u64"
          }
        ]
      }
    }
  ]
}