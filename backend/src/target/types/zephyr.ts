/**
 * Program IDL in camelCase format in order to be used in JS/TS.
 *
 * Note that this is only a type helper and is not the actual IDL. The original
 * IDL can be found at `target/idl/zephyr.json`.
 */
export type Zephyr = {
  address: "6MeH8JaSSJbrgEsWkpHFt2SnNSGfQ8sPUaugnagdqk8h";
  metadata: {
    name: "zephyr";
    version: "0.1.0";
    spec: "0.1.0";
    description: "Created with Anchor";
  };
  instructions: [
    {
      name: "callTrade";
      docs: [
        "Master trader calls a trade through their Master Execution Vault",
        "This is the ONLY way to execute trades that copiers will mirror",
      ];
      discriminator: [165, 255, 131, 157, 11, 192, 156, 200];
      accounts: [
        {
          name: "master";
          docs: ["The master trader (must sign to authorize trade)"];
          writable: true;
          signer: true;
        },
        {
          name: "config";
          docs: [
            "1. THE GLOBAL CONFIG (Singleton)",
            'We use b"config" to find the ONE global settings file.',
          ];
          pda: {
            seeds: [
              {
                kind: "const";
                value: [99, 111, 110, 102, 105, 103];
              },
            ];
          };
        },
        {
          name: "masterVault";
          docs: [
            "We use the master's key to find THEIR specific vault.",
            "The Master Execution Vault that will execute the trade",
          ];
          writable: true;
          pda: {
            seeds: [
              {
                kind: "const";
                value: [109, 97, 115, 116, 101, 114, 95, 118, 97, 117, 108, 116];
              },
              {
                kind: "account";
                path: "master";
              },
            ];
          };
        },
        {
          name: "platformFeeWallet";
          docs: ["Platform fee wallet (where platform fees go)"];
          writable: true;
        },
        {
          name: "systemProgram";
          docs: ["System program for fee transfers"];
          address: "11111111111111111111111111111111";
        },
      ];
      args: [
        {
          name: "tradeParams";
          type: {
            defined: {
              name: "tradeParams";
            };
          };
        },
      ];
    },
    {
      name: "deposit";
      docs: ["Deposit funds into copier vault"];
      discriminator: [242, 35, 198, 137, 82, 225, 242, 182];
      accounts: [
        {
          name: "copier";
          docs: ["The copier who owns the vault (must sign)"];
          writable: true;
          signer: true;
        },
        {
          name: "config";
          pda: {
            seeds: [
              {
                kind: "const";
                value: [99, 111, 110, 102, 105, 103];
              },
            ];
          };
        },
        {
          name: "vault";
          docs: ["The vault account to deposit into"];
          writable: true;
          pda: {
            seeds: [
              {
                kind: "const";
                value: [118, 97, 117, 108, 116];
              },
              {
                kind: "account";
                path: "copier";
              },
              {
                kind: "account";
                path: "vault.master_vault";
                account: "copierVault";
              },
            ];
          };
        },
        {
          name: "systemProgram";
          docs: ["System program for SOL transfers"];
          address: "11111111111111111111111111111111";
        },
      ];
      args: [
        {
          name: "amount";
          type: "u64";
        },
      ];
    },
    {
      name: "initializeConfig";
      docs: ["Initialize program config"];
      discriminator: [208, 127, 21, 1, 194, 190, 196, 70];
      accounts: [
        {
          name: "authority";
          writable: true;
          signer: true;
        },
        {
          name: "config";
          writable: true;
          pda: {
            seeds: [
              {
                kind: "const";
                value: [99, 111, 110, 102, 105, 103];
              },
            ];
          };
        },
        {
          name: "systemProgram";
          address: "11111111111111111111111111111111";
        },
      ];
      args: [
        {
          name: "platformFeeBps";
          type: "u16";
        },
        {
          name: "traderFeeBps";
          type: "u16";
        },
        {
          name: "maxSuccessFeeBps";
          type: "u16";
        },
        {
          name: "maxVolumeFeeBps";
          type: "u16";
        },
        {
          name: "maxRiskPct";
          type: "u8";
        },
        {
          name: "feeWallet";
          type: "pubkey";
        },
        {
          name: "authority";
          type: "pubkey";
        },
      ];
    },
    {
      name: "initializeCopierVault";
      docs: ["Initialize copier vault linked to a Master Execution Vault"];
      discriminator: [253, 2, 205, 24, 242, 143, 154, 232];
      accounts: [
        {
          name: "copier";
          docs: ["The copier creating the vault"];
          writable: true;
          signer: true;
        },
        {
          name: "masterWallet";
        },
        {
          name: "masterVault";
          docs: [
            "The Master Execution Vault to copy from",
            "CRITICAL: We link to the vault PDA, NOT the master wallet",
          ];
          pda: {
            seeds: [
              {
                kind: "const";
                value: [109, 97, 115, 116, 101, 114, 95, 118, 97, 117, 108, 116];
              },
              {
                kind: "account";
                path: "masterWallet";
              },
            ];
          };
        },
        {
          name: "copierVault";
          docs: [
            "The copier vault PDA account to create",
            'Derived from: ["copier_vault", master_vault]',
          ];
          writable: true;
          pda: {
            seeds: [
              {
                kind: "const";
                value: [118, 97, 117, 108, 116];
              },
              {
                kind: "account";
                path: "copier";
              },
              {
                kind: "account";
                path: "masterVault";
              },
            ];
          };
        },
        {
          name: "config";
          pda: {
            seeds: [
              {
                kind: "const";
                value: [99, 111, 110, 102, 105, 103];
              },
            ];
          };
        },
        {
          name: "systemProgram";
          address: "11111111111111111111111111111111";
        },
      ];
      args: [
        {
          name: "riskParams";
          type: {
            defined: {
              name: "riskParams";
            };
          };
        },
      ];
    },
    {
      name: "initializeMasterVault";
      docs: [
        "Initialize a Master Execution Vault for a master trader",
        "This is the ONLY way masters can execute copy-triggering trades",
      ];
      discriminator: [196, 143, 125, 69, 39, 128, 211, 78];
      accounts: [
        {
          name: "master";
          docs: ["The master trader creating their execution vault"];
          writable: true;
          signer: true;
        },
        {
          name: "masterVault";
          docs: [
            "The Master Execution Vault PDA to create",
            'Derived from: ["master_vault", master.key()]',
          ];
          writable: true;
          pda: {
            seeds: [
              {
                kind: "const";
                value: [109, 97, 115, 116, 101, 114, 95, 118, 97, 117, 108, 116];
              },
              {
                kind: "account";
                path: "master";
              },
            ];
          };
        },
        {
          name: "config";
          pda: {
            seeds: [
              {
                kind: "const";
                value: [99, 111, 110, 102, 105, 103];
              },
            ];
          };
        },
        {
          name: "systemProgram";
          address: "11111111111111111111111111111111";
        },
      ];
      args: [
        {
          name: "successFeePercent";
          type: "u16";
        },
        {
          name: "volumeFeePercent";
          type: "u16";
        },
        {
          name: "takeProfitTriggerBps";
          type: "u16";
        },
        {
          name: "takeProfitSellBps";
          type: "u16";
        },
      ];
    },
    {
      name: "pauseCopierVault";
      discriminator: [62, 220, 134, 153, 130, 62, 16, 82];
      accounts: [
        {
          name: "copier";
          signer: true;
        },
        {
          name: "copierVault";
          writable: true;
          pda: {
            seeds: [
              {
                kind: "const";
                value: [118, 97, 117, 108, 116];
              },
              {
                kind: "account";
                path: "copier";
              },
              {
                kind: "account";
                path: "copier_vault.master_vault";
                account: "copierVault";
              },
            ];
          };
        },
      ];
      args: [];
    },
    {
      name: "pauseMasterVault";
      discriminator: [184, 195, 194, 200, 163, 191, 147, 222];
      accounts: [
        {
          name: "master";
          signer: true;
        },
        {
          name: "masterVault";
          writable: true;
          pda: {
            seeds: [
              {
                kind: "const";
                value: [109, 97, 115, 116, 101, 114, 95, 118, 97, 117, 108, 116];
              },
              {
                kind: "account";
                path: "master";
              },
            ];
          };
        },
      ];
      args: [];
    },
    {
      name: "resumeCopierVault";
      discriminator: [2, 120, 4, 228, 81, 95, 80, 16];
      accounts: [
        {
          name: "copier";
          signer: true;
        },
        {
          name: "copierVault";
          writable: true;
          pda: {
            seeds: [
              {
                kind: "const";
                value: [118, 97, 117, 108, 116];
              },
              {
                kind: "account";
                path: "copier";
              },
              {
                kind: "account";
                path: "copier_vault.master_vault";
                account: "copierVault";
              },
            ];
          };
        },
      ];
      args: [];
    },
    {
      name: "resumeMasterVault";
      discriminator: [139, 130, 203, 150, 10, 208, 106, 124];
      accounts: [
        {
          name: "master";
          signer: true;
        },
        {
          name: "masterVault";
          writable: true;
          pda: {
            seeds: [
              {
                kind: "const";
                value: [109, 97, 115, 116, 101, 114, 95, 118, 97, 117, 108, 116];
              },
              {
                kind: "account";
                path: "master";
              },
            ];
          };
        },
      ];
      args: [];
    },
    {
      name: "updateConfig";
      discriminator: [29, 158, 252, 191, 10, 83, 219, 99];
      accounts: [
        {
          name: "authority";
          writable: true;
          signer: true;
          relations: ["config"];
        },
        {
          name: "config";
          writable: true;
          pda: {
            seeds: [
              {
                kind: "const";
                value: [99, 111, 110, 102, 105, 103];
              },
            ];
          };
        },
      ];
      args: [
        {
          name: "platformFeeBps";
          type: {
            option: "u16";
          };
        },
        {
          name: "traderFeeBps";
          type: {
            option: "u16";
          };
        },
        {
          name: "maxSuccessFeeBps";
          type: {
            option: "u16";
          };
        },
        {
          name: "maxVolumeFeeBps";
          type: {
            option: "u16";
          };
        },
        {
          name: "maxRiskPct";
          type: {
            option: "u8";
          };
        },
        {
          name: "feeWallet";
          type: {
            option: "pubkey";
          };
        },
        {
          name: "authority";
          type: {
            option: "pubkey";
          };
        },
      ];
    },
    {
      name: "updateFeeWallet";
      docs: [
        "Update the fee wallet address",
        "Enables migration: simple wallet -> multisig -> DAO",
      ];
      discriminator: [236, 164, 201, 6, 176, 37, 80, 17];
      accounts: [
        {
          name: "authority";
          docs: ["The current authority"];
          writable: true;
          signer: true;
          relations: ["config"];
        },
        {
          name: "config";
          docs: ["The Config to update"];
          writable: true;
          pda: {
            seeds: [
              {
                kind: "const";
                value: [99, 111, 110, 102, 105, 103];
              },
            ];
          };
        },
        {
          name: "newFeeWallet";
          docs: ["We don't validate this account because it could be a multisig or program"];
        },
      ];
      args: [];
    },
    {
      name: "withdraw";
      docs: ["Withdraw SOL from copier vault"];
      discriminator: [183, 18, 70, 156, 148, 109, 161, 34];
      accounts: [
        {
          name: "copier";
          docs: ["The copier who owns the vault (must sign)"];
          writable: true;
          signer: true;
        },
        {
          name: "vault";
          docs: ["The vault account to withdraw from"];
          writable: true;
          pda: {
            seeds: [
              {
                kind: "const";
                value: [118, 97, 117, 108, 116];
              },
              {
                kind: "account";
                path: "copier";
              },
              {
                kind: "account";
                path: "vault.master_vault";
                account: "copierVault";
              },
            ];
          };
        },
        {
          name: "systemProgram";
          docs: ["System program (required for account validation)"];
          address: "11111111111111111111111111111111";
        },
      ];
      args: [
        {
          name: "amount";
          type: "u64";
        },
      ];
    },
  ];
  accounts: [
    {
      name: "config";
      discriminator: [155, 12, 170, 224, 30, 250, 204, 130];
    },
    {
      name: "copierVault";
      discriminator: [65, 222, 118, 10, 91, 225, 46, 127];
    },
    {
      name: "masterExecutionVault";
      discriminator: [155, 50, 126, 91, 210, 175, 31, 2];
    },
  ];
  events: [
    {
      name: "copierVaultStatusEvent";
      discriminator: [240, 205, 143, 162, 246, 165, 192, 202];
    },
    {
      name: "depositEvent";
      discriminator: [120, 248, 61, 83, 31, 142, 107, 144];
    },
    {
      name: "feeCollectedEvent";
      discriminator: [142, 253, 94, 133, 187, 191, 46, 40];
    },
    {
      name: "feeWalletUpdated";
      discriminator: [239, 21, 163, 102, 93, 63, 3, 248];
    },
    {
      name: "masterVaultStatusEvent";
      discriminator: [248, 24, 50, 203, 27, 165, 59, 34];
    },
    {
      name: "positionStateChangedEvent";
      discriminator: [160, 106, 96, 30, 50, 177, 145, 6];
    },
    {
      name: "tradeExecutedEvent";
      discriminator: [177, 28, 68, 220, 129, 3, 100, 52];
    },
    {
      name: "tradeMirroredEvent";
      discriminator: [154, 42, 43, 97, 215, 53, 240, 145];
    },
    {
      name: "vaultCreatedEvent";
      discriminator: [81, 80, 244, 58, 136, 54, 236, 111];
    },
  ];
  errors: [
    {
      code: 6000;
      name: "masterVaultPaused";
      msg: "Master vault is currently paused";
    },
    {
      code: 6001;
      name: "masterVaultNotPaused";
      msg: "Master Vault is not paused";
    },
    {
      code: 6002;
      name: "masterVaultNotFound";
      msg: "Master Execution Vault not found";
    },
    {
      code: 6003;
      name: "unauthorizedMaster";
      msg: "Unauthorized - you are not the master of this vault";
    },
    {
      code: 6004;
      name: "invalidFeeConfig";
      msg: "Invalid fee configuration - exceeds maximum allowed";
    },
    {
      code: 6005;
      name: "masterFeeExceedsConfig";
      msg: "Master vault fees exceed maximum allowed in global config";
    },
    {
      code: 6006;
      name: "copierVaultPaused";
      msg: "Copier Vault is currently paused";
    },
    {
      code: 6007;
      name: "copierVaultNotPaused";
      msg: "Copier Vault is not paused";
    },
    {
      code: 6008;
      name: "unauthorizedAccess";
      msg: "Unauthorized access - you do not own this vault";
    },
    {
      code: 6009;
      name: "vaultAlreadyPaused";
      msg: "Vault is already in the requested state (Paused)";
    },
    {
      code: 6010;
      name: "vaultNotPaused";
      msg: "Vault is already in the requested state (Active)";
    },
    {
      code: 6011;
      name: "tradeSizeExceeded";
      msg: "Trade size exceeds maximum allowed percentage";
    },
    {
      code: 6012;
      name: "invalidRiskParams";
      msg: "Invalid risk parameters provided";
    },
    {
      code: 6013;
      name: "invalidTakeProfitParameters";
      msg: "Invalid take profit parameters";
    },
    {
      code: 6014;
      name: "maxLossExceeded";
      msg: "Maximum loss limit exceeded relative to total deposits";
    },
    {
      code: 6015;
      name: "maxDrawdownExceeded";
      msg: "Maximum drawdown exceeded relative to peak balance";
    },
    {
      code: 6016;
      name: "invalidAllocationPercentage";
      msg: "Invalid allocation percentage. Must be between 1 and 100";
    },
    {
      code: 6017;
      name: "insufficientBalance";
      msg: "Insufficient balance for this operation";
    },
    {
      code: 6018;
      name: "mathOverflow";
      msg: "Arithmetic overflow or underflow occurred";
    },
    {
      code: 6019;
      name: "invalidAmount";
      msg: "Invalid amount - must be greater than 0";
    },
    {
      code: 6020;
      name: "invalidTradeAmount";
      msg: "Invalid trade amount";
    },
    {
      code: 6021;
      name: "invalidTokenPair";
      msg: "Invalid token pair - source and destination tokens cannot be the same";
    },
    {
      code: 6022;
      name: "tradeFromWalletNotAllowed";
      msg: "Direct wallet trades not allowed - must use Master Execution Vault";
    },
  ];
  types: [
    {
      name: "config";
      type: {
        kind: "struct";
        fields: [
          {
            name: "platformFeeBps";
            docs: ["Platform's share of fees in basis points (e.g., 2000 = 20%)"];
            type: "u16";
          },
          {
            name: "traderFeeBps";
            docs: [
              "Master trader's share of fees in basis points (e.g., 8000 = 80%)",
              "Note: platform_fees_bps + trader_fee_bps should = 10000 (100%)",
            ];
            type: "u16";
          },
          {
            name: "maxSuccessFeeBps";
            docs: [
              "Maximum success fee a master can charge (basis points)",
              "E.g., 5000 = 50% max success fee",
            ];
            type: "u16";
          },
          {
            name: "maxVolumeFeeBps";
            docs: [
              "Maximum volume fee a master can charge (basis points)",
              "E.g., 100 = 1% max volume fee",
            ];
            type: "u16";
          },
          {
            name: "maxRiskPct";
            docs: ["Maximum percentage for risk parameters (loss, trade size, drawdown)"];
            type: "u8";
          },
          {
            name: "feeWallet";
            docs: [
              "Wallet address where platform fees are collected",
              "Can be updated to migrate from simple wallet -> multisig -> DAO treasury",
            ];
            type: "pubkey";
          },
          {
            name: "authority";
            docs: [
              "Authrity: who can update this config",
              "Should be founder initially, then multisg, then DAO",
            ];
            type: "pubkey";
          },
          {
            name: "bump";
            docs: ["PDA bump seed"];
            type: "u8";
          },
          {
            name: "admin";
            docs: ["Admin public key, who can update the config"];
            type: "pubkey";
          },
        ];
      };
    },
    {
      name: "copierVault";
      docs: [
        "Represents a copier's vault.",
        "CRITICAL: Links to Master Execution vault PDA. not master wallet",
      ];
      type: {
        kind: "struct";
        fields: [
          {
            name: "copier";
            docs: ["The copier who owns this vault"];
            type: "pubkey";
          },
          {
            name: "masterVault";
            docs: [
              "CRITICAL: Master execution Vault PDA (Not master wallet)",
              "This ensures copiers only mirror vault-executed trades",
            ];
            type: "pubkey";
          },
          {
            name: "balance";
            docs: ["Current balance (in lamports for SOL, or token amount)"];
            type: "u64";
          },
          {
            name: "totalDeposited";
            docs: ["Total amount deposited (for PnL calculation)"];
            type: "u64";
          },
          {
            name: "riskParams";
            docs: ["Risk management parameters"];
            type: {
              defined: {
                name: "riskParams";
              };
            };
          },
          {
            name: "stats";
            docs: ["Perfromance tracking"];
            type: {
              defined: {
                name: "vaultStats";
              };
            };
          },
          {
            name: "isPaused";
            docs: ["Vault status"];
            type: "bool";
          },
          {
            name: "createdAt";
            docs: ["Time Created"];
            type: "i64";
          },
          {
            name: "bump";
            docs: ["Bump seed for PDA derivation"];
            type: "u8";
          },
          {
            name: "lastSyncedPositionId";
            docs: ["Last synced master position ID"];
            type: "u64";
          },
          {
            name: "currentPosition";
            docs: ["Current active position"];
            type: {
              defined: {
                name: "positionData";
              };
            };
          },
          {
            name: "takeProfitTriggerBps";
            docs: ["Profit-taking parameters (can override master's to be stricter)"];
            type: "u16";
          },
          {
            name: "takeProfitSellBps";
            type: "u16";
          },
          {
            name: "copyActive";
            docs: ["Re-entry configuration"];
            type: "bool";
          },
          {
            name: "allowReentryAfterFullExit";
            type: "bool";
          },
          {
            name: "totalRealizedProfit";
            docs: ["Performance tracking"];
            type: "i64";
          },
          {
            name: "highWaterMark";
            type: "u64";
          },
        ];
      };
    },
    {
      name: "copierVaultStatusEvent";
      type: {
        kind: "struct";
        fields: [
          {
            name: "copierVault";
            type: "pubkey";
          },
          {
            name: "actionBy";
            type: "pubkey";
          },
          {
            name: "isPaused";
            type: "bool";
          },
          {
            name: "timestamp";
            type: "i64";
          },
        ];
      };
    },
    {
      name: "depositEvent";
      type: {
        kind: "struct";
        fields: [
          {
            name: "vault";
            type: "pubkey";
          },
          {
            name: "depositor";
            type: "pubkey";
          },
          {
            name: "amount";
            type: "u64";
          },
          {
            name: "newBalance";
            type: "u64";
          },
          {
            name: "timestamp";
            type: "i64";
          },
        ];
      };
    },
    {
      name: "feeCollectedEvent";
      docs: ["Event emitted when fees are collected"];
      type: {
        kind: "struct";
        fields: [
          {
            name: "masterVault";
            type: "pubkey";
          },
          {
            name: "tradeSignature";
            type: "string";
          },
          {
            name: "totalFee";
            docs: ["Will be populated in M2 week 6 with real trade"];
            type: "u64";
          },
          {
            name: "platformFee";
            type: "u64";
          },
          {
            name: "traderFee";
            type: "u64";
          },
          {
            name: "platformWallet";
            type: "pubkey";
          },
          {
            name: "timestamp";
            type: "i64";
          },
        ];
      };
    },
    {
      name: "feeWalletUpdated";
      docs: [
        "Event emitted when fee wallet is updated",
        "Important for tracking governance transitions",
      ];
      type: {
        kind: "struct";
        fields: [
          {
            name: "oldWallet";
            type: "pubkey";
          },
          {
            name: "newWallet";
            type: "pubkey";
          },
          {
            name: "updatedBy";
            type: "pubkey";
          },
          {
            name: "timestamp";
            type: "i64";
          },
        ];
      };
    },
    {
      name: "masterExecutionVault";
      type: {
        kind: "struct";
        fields: [
          {
            name: "masterWallet";
            docs: ["The master trader who owns this vault"];
            type: "pubkey";
          },
          {
            name: "totalDeposits";
            docs: ["Total deposits"];
            type: "u64";
          },
          {
            name: "successFeePercent";
            type: "u16";
          },
          {
            name: "volumeFeePercent";
            type: "u16";
          },
          {
            name: "totalVolume";
            type: "u64";
          },
          {
            name: "totalFeesEarned";
            type: "u64";
          },
          {
            name: "totalTrades";
            type: "u32";
          },
          {
            name: "isPaused";
            docs: ["Vault status"];
            type: "bool";
          },
          {
            name: "createdAt";
            docs: ["Time created"];
            type: "i64";
          },
          {
            name: "bump";
            docs: ["PDA bump seed"];
            type: "u8";
          },
          {
            name: "positionCounter";
            docs: ["position counter. (increments on each. new postion)"];
            type: "u64";
          },
          {
            name: "currentPosition";
            docs: [
              "Current active position (simplied for MVP - single asset)",
              "for multi-asset in the future, this becomes seperate PositionAccount PDAs",
            ];
            type: {
              defined: {
                name: "positionData";
              };
            };
          },
          {
            name: "totalRealizedProfit";
            type: "i64";
          },
          {
            name: "takeProfitTriggerBps";
            docs: ["progit taking parameters"];
            type: "u16";
          },
          {
            name: "takeProfitSellBps";
            type: "u16";
          },
          {
            name: "highWaterMark";
            docs: ["High-water mark for fee calculation"];
            type: "u64";
          },
        ];
      };
    },
    {
      name: "masterVaultStatusEvent";
      type: {
        kind: "struct";
        fields: [
          {
            name: "masterVault";
            type: "pubkey";
          },
          {
            name: "actionBy";
            type: "pubkey";
          },
          {
            name: "isPaused";
            type: "bool";
          },
          {
            name: "timestamp";
            type: "i64";
          },
        ];
      };
    },
    {
      name: "positionData";
      docs: [
        "Position data for tracking individual asset positions",
        "This will be embedded in MasterExecution Vault and CopierVault",
      ];
      type: {
        kind: "struct";
        fields: [
          {
            name: "positionId";
            docs: ["Unique position ID (increments on full exit -> re-entry)"];
            type: "u64";
          },
          {
            name: "state";
            docs: ["Current state"];
            type: {
              defined: {
                name: "positionState";
              };
            };
          },
          {
            name: "entryPrice";
            docs: [
              "Entry price (weighted average for partial re-enteries)",
              "Stored in basis point (e.g., $100.00 = 10000)",
            ];
            type: "u64";
          },
          {
            name: "size";
            docs: ["Current position size (in basis units)"];
            type: "u64";
          },
          {
            name: "realizedProfit";
            docs: ["Realized profit from this position (accumulated)"];
            type: "i64";
          },
          {
            name: "profitTaken";
            docs: ["Has profut-taken been triggered for this position?"];
            type: "bool";
          },
          {
            name: "openedAt";
            docs: ["Timestamp when position was opened"];
            type: "i64";
          },
          {
            name: "lastUpdated";
            docs: ["Timestamp of last update"];
            type: "i64";
          },
        ];
      };
    },
    {
      name: "positionState";
      docs: ["Position state machine for tracking position lifecycle"];
      type: {
        kind: "enum";
        variants: [
          {
            name: "closed";
          },
          {
            name: "open";
          },
          {
            name: "partialClosed";
          },
        ];
      };
    },
    {
      name: "positionStateChangedEvent";
      docs: ["Event emitted when position state changes"];
      type: {
        kind: "struct";
        fields: [
          {
            name: "vault";
            type: "pubkey";
          },
          {
            name: "positionId";
            type: "u64";
          },
          {
            name: "assetMint";
            type: "pubkey";
          },
          {
            name: "oldState";
            type: {
              defined: {
                name: "positionState";
              };
            };
          },
          {
            name: "newState";
            type: {
              defined: {
                name: "positionState";
              };
            };
          },
          {
            name: "timestamp";
            type: "i64";
          },
        ];
      };
    },
    {
      name: "riskParams";
      docs: ["Risk management parameters (set by copier)"];
      type: {
        kind: "struct";
        fields: [
          {
            name: "maxLossPct";
            docs: ["Maximum loss as percentage (e.g., 20 = 20%)"];
            type: "u8";
          },
          {
            name: "maxTradeSizePct";
            docs: ["Maximum trade size as percentage (e.g., 10 = 10%)"];
            type: "u8";
          },
          {
            name: "maxDrawdownPct";
            docs: ["Maximum drawdown percentage"];
            type: "u8";
          },
        ];
      };
    },
    {
      name: "tradeExecutedEvent";
      docs: ["Emitted when a trade is executed on a master vault"];
      type: {
        kind: "struct";
        fields: [
          {
            name: "masterVault";
            type: "pubkey";
          },
          {
            name: "masterWallet";
            type: "pubkey";
          },
          {
            name: "tokenIn";
            type: "pubkey";
          },
          {
            name: "tokenOut";
            type: "pubkey";
          },
          {
            name: "amountIn";
            type: "u64";
          },
          {
            name: "minAmountOut";
            type: "u64";
          },
          {
            name: "timestamp";
            type: "i64";
          },
          {
            name: "positionId";
            docs: ["Position ID (for copiers to track which position to mirror)"];
            type: "u64";
          },
          {
            name: "tradeType";
            docs: ["Trade type classification"];
            type: {
              defined: {
                name: "tradeType";
              };
            };
          },
          {
            name: "price";
            docs: ["Execution price (oracle price at trade time)"];
            type: "u64";
          },
          {
            name: "positionState";
            docs: ["New position state after trade"];
            type: {
              defined: {
                name: "positionState";
              };
            };
          },
          {
            name: "entryPrice";
            type: "u64";
          },
          {
            name: "positionSize";
            docs: ["Current position size after trade"];
            type: "u64";
          },
          {
            name: "realizedProfit";
            docs: ["Realized profit from this trade (0 for buys)"];
            type: "i64";
          },
        ];
      };
    },
    {
      name: "tradeMirroredEvent";
      docs: ["Event emittef when a copier mirrors a master trade"];
      type: {
        kind: "struct";
        fields: [
          {
            name: "copierVault";
            type: "pubkey";
          },
          {
            name: "masterVault";
            type: "pubkey";
          },
          {
            name: "masterPositionId";
            type: "u64";
          },
          {
            name: "assetMint";
            type: "pubkey";
          },
          {
            name: "tradeType";
            type: {
              defined: {
                name: "tradeType";
              };
            };
          },
          {
            name: "masterAmount";
            type: "u64";
          },
          {
            name: "copierAmount";
            type: "u64";
          },
          {
            name: "price";
            type: "u64";
          },
          {
            name: "slippageBps";
            type: "u16";
          },
          {
            name: "timestamp";
            type: "i64";
          },
          {
            name: "fullyExecuted";
            type: "bool";
          },
          {
            name: "filledAmount";
            type: "u64";
          },
        ];
      };
    },
    {
      name: "tradeParams";
      docs: ["Trade parameters"];
      type: {
        kind: "struct";
        fields: [
          {
            name: "tokenIn";
            type: "pubkey";
          },
          {
            name: "tokenOut";
            type: "pubkey";
          },
          {
            name: "amountIn";
            type: "u64";
          },
          {
            name: "minAmountOut";
            type: "u64";
          },
          {
            name: "oraclePrice";
            type: "u64";
          },
          {
            name: "tradeType";
            type: {
              defined: {
                name: "tradeType";
              };
            };
          },
        ];
      };
    },
    {
      name: "tradeType";
      docs: ["Trade type classification for events"];
      type: {
        kind: "enum";
        variants: [
          {
            name: "buy";
          },
          {
            name: "sell";
          },
          {
            name: "partialSell";
          },
        ];
      };
    },
    {
      name: "vaultCreatedEvent";
      type: {
        kind: "struct";
        fields: [
          {
            name: "masterVault";
            docs: ["Master vault address (Some if master, None if copier)"];
            type: {
              option: "pubkey";
            };
          },
          {
            name: "copierVault";
            docs: ["Copier vault address (Some if copier, None if master)"];
            type: {
              option: "pubkey";
            };
          },
          {
            name: "masterWallet";
            docs: ["Master wallet address (for master vaults)"];
            type: {
              option: "pubkey";
            };
          },
          {
            name: "copierWallet";
            docs: ["Copier wallet address (for copier vaults)"];
            type: {
              option: "pubkey";
            };
          },
          {
            name: "timestamp";
            docs: ["Timestamp pf creation"];
            type: "i64";
          },
        ];
      };
    },
    {
      name: "vaultStats";
      docs: ["Vault performance statistics"];
      type: {
        kind: "struct";
        fields: [
          {
            name: "peakBalance";
            docs: ["Highest balance reached (for high-water mark)"];
            type: "u64";
          },
          {
            name: "totalTrades";
            docs: ["Total number of trades executed"];
            type: "u32";
          },
          {
            name: "winningTrades";
            docs: ["number of winning trades"];
            type: "u32";
          },
          {
            name: "feesOwed";
            docs: ["accumulated fees owed to master"];
            type: "u64";
          },
          {
            name: "copyCount";
            docs: ["copy count"];
            type: "u32";
          },
          {
            name: "allocationPercentage";
            docs: ["Allocation percentage"];
            type: "u32";
          },
        ];
      };
    },
  ];
};
