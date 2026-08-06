
# Zephyr Wallet

Authority/deployer wallet: 5re2uLaNkMnJijrErBsPXcirBQBGTpXqQqpfnZ9S5euu

For production, we should separate these — set the fee_wallet to a dedicated wallet (multisig recommended) via update_config.

- Wallet Roles Needed for Production

| Wallet               | On-chain Field                      | Purpose                                         | Who Controls                |
|----------------------|-------------------------------------|-------------------------------------------------|-----------------------------|
| Authority            | Config.authority                    | Can update all configs, transfer authority      | Founder/DAO                 |
| Admin                | Config.admin                        | Set verified flags, approve tier downgrades, emergency pause | Operations team|
| Fee Wallet           | Config.fee_wallet                   | Receives platform fee from every trade          | Founder/DAO treasury        |
| Trusted Executor     | Config.trusted_executor             | Calls mirror_trade, profit-take, stop-loss, configure_stop_loss | Backend keeper service |
| Deployer             | Program upgrade authority           | Deploys program upgrades                        | Founder                     |

Currently: fee_wallet = deployer = authority = all the same wallet.
For production we need at minimum 4 separate wallets: `authority`, `admin`, `fee_wallet` (treasury), and `indexer_executor`.

| #  | Wallet              | Purpose                                         | Current (dev)          | Production                              |
|----|---------------------|-------------------------------------------------|------------------------|-----------------------------------------|
| 1  | Authority           | Update all configs, transfer authority          | Deployer wallet        | 2hbmrFTkngEWnHHz7Eya2gjYfJHHcboUyQphUS9t5aA4 |
| 2  | Admin               | Verified flags, tier approval, emergency pause  | Deployer wallet        | 7dJnRQ7tQC9xc7p51KtUm8z8XKLMBzgx57AABZ4a4BpZ |
| 3  | Fee Wallet          | Receives platform fee from every trade          | Deployer wallet        | DAbz9D6tXtw8mFqW4HkYnTyoecxia3gk2mvb3suiL5tM |
| 4  | Trusted Executor    | Calls mirror_trade, profit-take, stop-loss, configure_stop_loss | Deployer wallet | GehbXpaTFNbRGNukRuww8ZBNgt7MctKpJ342VCHD1zg7 |

- Jito Tip information:

Jito tips are deducted from the **platform fee** before it's transferred to the fee wallet.

| Path    | Source                    | Amount                                        |
|---------|---------------------------|-----------------------------------------------|
| Mirror  | Copier vault platform fee | 0.0001 SOL (deducted before fee transfer)     |
| Master  | Master vault platform fee | 0.001 SOL (deducted before fee transfer)      |

- How much SOL do these wallets need?

| Wallet              | Needs SOL? | Minimum      | Why                                                    |
|---------------------|------------|--------------|--------------------------------------------------------|
| Authority           | No         | 0            | Only signs config updates — no on-chain balance needed |
| Admin               | No         | 0            | Only signs admin actions — no on-chain balance needed  |
| Fee Wallet          | No         | 0            | Only receives fees — never sends                       |
| Deployer            | Yes        | ~6.1 SOL     | Already funded — holds program rent                    |
| Trusted Executor    | Yes        | ~0.1 SOL     | Pays tx fees + rent for PDA creation (init_if_needed)  |

The trusted executor needs funding because:

1. It pays transaction fees for mirror_trade, trigger_profit_take, trigger_stop_loss, and configure_master_stop_loss
2. trigger_profit_take and trigger_stop_loss use `init_if_needed` on the master_trade PDA, which costs ~0.006 SOL in rent per call

| Instruction                      | Purpose                                          | Who calls it                       |
|----------------------------------|--------------------------------------------------|------------------------------------|
| mirror_trade                     | Mirrors master trades to copier vaults           | Indexer service (trusted_executor) |
| trigger_profit_take              | Auto-sells tokens when profit target is hit      | Backend keeper service             |
| trigger_stop_loss                | Auto-sells tokens when loss threshold is hit     | Backend keeper service             |
| configure_master_stop_loss       | Sets stop-loss parameters                        | Backend keeper service             |

**Note:** The trusted executor is a hot wallet (private key stored on our backend server).
