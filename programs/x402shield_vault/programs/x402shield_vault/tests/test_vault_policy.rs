use {
    anchor_lang::{
        prelude::Pubkey,
        solana_program::{
            instruction::Instruction, program_option::COption, system_program,
        },
        AccountDeserialize, InstructionData, ToAccountMetas,
    },
    anchor_spl::{
        associated_token::{
            get_associated_token_address,
            spl_associated_token_account::instruction::create_associated_token_account,
            ID as ASSOCIATED_TOKEN_PROGRAM_ID,
        },
        token::{
            spl_token::{
                instruction::{approve, mint_to, revoke, transfer_checked},
                state::{Account as SplTokenAccount, Mint as SplMint},
            },
            ID as TOKEN_PROGRAM_ID,
        },
    },
    litesvm::LiteSVM,
    solana_account::Account as SolanaAccount,
    solana_clock::Clock,
    solana_instruction_error::InstructionError,
    solana_keypair::Keypair,
    solana_message::{Message, VersionedMessage},
    solana_program_pack::Pack,
    solana_signer::Signer,
    solana_transaction::versioned::VersionedTransaction,
    solana_transaction_error::TransactionError,
    x402shield_vault::{
        constants::*,
        error::PolicyViolation,
        state::{
            EscalationRequest, MerchantEntry, PolicyVault, SessionKey,
            ESCALATION_REQUEST_ACCOUNT_SIZE, POLICY_VAULT_ACCOUNT_SIZE,
            SESSION_KEY_ACCOUNT_SIZE,
        },
    },
};

struct TestCtx {
    program_id: Pubkey,
    owner: Keypair,
    proxy_fee_payer: Keypair,
    mint_authority: Keypair,
    policy_vault: Pubkey,
    vault_usdc_ata: Pubkey,
    user_usdc_ata: Pubkey,
}

fn setup_env() -> (LiteSVM, TestCtx) {
    let program_id = x402shield_vault::id();
    let mut svm = LiteSVM::new();
    let bytes = include_bytes!(concat!(
        env!("CARGO_TARGET_TMPDIR"),
        "/../deploy/x402shield_vault.so"
    ));
    svm.add_program(program_id, bytes).unwrap();

    let owner = Keypair::new();
    let proxy_fee_payer = Keypair::new();
    let mint_authority = Keypair::new();

    svm.airdrop(&owner.pubkey(), 10_000_000_000).unwrap();
    svm.airdrop(&proxy_fee_payer.pubkey(), 10_000_000_000).unwrap();

    let mut clock = Clock::default();
    clock.unix_timestamp = 1_700_000_000;
    svm.set_sysvar(&clock);

    let mut mint_data = vec![0u8; SplMint::LEN];
    SplMint {
        mint_authority: COption::Some(mint_authority.pubkey()),
        supply: 0,
        decimals: USDC_DECIMALS,
        is_initialized: true,
        freeze_authority: COption::None,
    }
    .pack_into_slice(&mut mint_data);

    svm.set_account(
        DEVNET_USDC_MINT,
        SolanaAccount {
            lamports: 10_000_000,
            data: mint_data,
            owner: TOKEN_PROGRAM_ID,
            executable: false,
            rent_epoch: 0,
        },
    )
    .unwrap();

    let (policy_vault, _) = Pubkey::find_program_address(
        &[POLICY_VAULT_SEED, owner.pubkey().as_ref()],
        &program_id,
    );
    let vault_usdc_ata = get_associated_token_address(&policy_vault, &DEVNET_USDC_MINT);
    let user_usdc_ata = get_associated_token_address(&owner.pubkey(), &DEVNET_USDC_MINT);

    let create_user_ata_ix = create_associated_token_account(
        &owner.pubkey(),
        &owner.pubkey(),
        &DEVNET_USDC_MINT,
        &TOKEN_PROGRAM_ID,
    );
    let mint_to_user_ix = mint_to(
        &TOKEN_PROGRAM_ID,
        &DEVNET_USDC_MINT,
        &user_usdc_ata,
        &mint_authority.pubkey(),
        &[],
        100_000_000,
    )
    .unwrap();
    send_tx(
        &mut svm,
        &[create_user_ata_ix, mint_to_user_ix],
        &owner.pubkey(),
        &[&owner, &mint_authority],
    )
    .unwrap();

    let ctx = TestCtx {
        program_id,
        owner,
        proxy_fee_payer,
        mint_authority,
        policy_vault,
        vault_usdc_ata,
        user_usdc_ata,
    };
    (svm, ctx)
}

fn send_tx(
    svm: &mut LiteSVM,
    instructions: &[Instruction],
    payer: &Pubkey,
    signers: &[&Keypair],
) -> litesvm::types::TransactionResult {
    svm.expire_blockhash();
    let blockhash = svm.latest_blockhash();
    let msg = Message::new_with_blockhash(instructions, Some(payer), &blockhash);
    let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), signers).unwrap();
    svm.send_transaction(tx)
}

fn assert_policy_error(res: litesvm::types::TransactionResult, expected: PolicyViolation) {
    let expected_code: u32 = expected.into();
    let err = res.expect_err("expected transaction to fail with PolicyViolation");
    match err.err {
        TransactionError::InstructionError(_, InstructionError::Custom(code)) => {
            assert_eq!(
                code,
                expected_code,
                "expected PolicyViolation code {} ({:?}), got {} (logs: {})",
                expected_code,
                expected,
                code,
                err.meta.pretty_logs()
            );
        }
        other => panic!(
            "expected Custom({}), got {:?} (logs: {})",
            expected_code,
            other,
            err.meta.pretty_logs()
        ),
    }
}

fn read_account<T: AccountDeserialize>(svm: &LiteSVM, address: &Pubkey) -> T {
    let acct = svm.get_account(address).expect("account should exist");
    let mut data: &[u8] = &acct.data;
    T::try_deserialize(&mut data).expect("account should deserialize")
}

fn read_token_account(svm: &LiteSVM, address: &Pubkey) -> SplTokenAccount {
    let acct = svm.get_account(address).expect("token account should exist");
    SplTokenAccount::unpack(&acct.data).expect("valid SPL token account")
}

fn advance_clock(svm: &mut LiteSVM, delta_seconds: i64) -> i64 {
    let mut clock = svm.get_sysvar::<Clock>();
    clock.unix_timestamp += delta_seconds;
    let ts = clock.unix_timestamp;
    svm.set_sysvar(&clock);
    ts
}

fn init_vault_ix(
    ctx: &TestCtx,
    per_tx_cap: u64,
    hourly_cap: u64,
    allowlist: Vec<MerchantEntry>,
) -> Instruction {
    Instruction::new_with_bytes(
        ctx.program_id,
        &x402shield_vault::instruction::InitVault {
            per_tx_cap,
            hourly_cap,
            initial_allowlist: allowlist,
        }
        .data(),
        x402shield_vault::accounts::InitVault {
            owner: ctx.owner.pubkey(),
            policy_vault: ctx.policy_vault,
            mint: DEVNET_USDC_MINT,
            vault_token_account: ctx.vault_usdc_ata,
            system_program: system_program::ID,
            token_program: TOKEN_PROGRAM_ID,
            associated_token_program: ASSOCIATED_TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
    )
}

fn deposit_ix(ctx: &TestCtx, amount: u64) -> Instruction {
    Instruction::new_with_bytes(
        ctx.program_id,
        &x402shield_vault::instruction::DepositUsdc { amount }.data(),
        x402shield_vault::accounts::DepositUsdc {
            owner: ctx.owner.pubkey(),
            policy_vault: ctx.policy_vault,
            user_token_account: ctx.user_usdc_ata,
            vault_token_account: ctx.vault_usdc_ata,
            mint: DEVNET_USDC_MINT,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
    )
}

fn withdraw_ix(ctx: &TestCtx, amount: u64) -> Instruction {
    Instruction::new_with_bytes(
        ctx.program_id,
        &x402shield_vault::instruction::WithdrawUsdc { amount }.data(),
        x402shield_vault::accounts::WithdrawUsdc {
            owner: ctx.owner.pubkey(),
            policy_vault: ctx.policy_vault,
            vault_token_account: ctx.vault_usdc_ata,
            user_token_account: ctx.user_usdc_ata,
            mint: DEVNET_USDC_MINT,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
    )
}

fn update_policy_ix(
    ctx: &TestCtx,
    per_tx_cap: u64,
    hourly_cap: u64,
    allowlist: Vec<MerchantEntry>,
) -> Instruction {
    Instruction::new_with_bytes(
        ctx.program_id,
        &x402shield_vault::instruction::UpdatePolicy {
            per_tx_cap,
            hourly_cap,
            allowlist,
        }
        .data(),
        x402shield_vault::accounts::UpdatePolicy {
            owner: ctx.owner.pubkey(),
            policy_vault: ctx.policy_vault,
        }
        .to_account_metas(None),
    )
}

fn derive_session_pda(ctx: &TestCtx, session_pubkey: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(
        &[
            SESSION_KEY_SEED,
            ctx.policy_vault.as_ref(),
            session_pubkey.as_ref(),
        ],
        &ctx.program_id,
    )
    .0
}

fn derive_escalation_pda(ctx: &TestCtx, session_key_pda: &Pubkey, nonce: u64) -> Pubkey {
    Pubkey::find_program_address(
        &[
            ESCALATION_SEED,
            session_key_pda.as_ref(),
            &nonce.to_le_bytes(),
        ],
        &ctx.program_id,
    )
    .0
}

fn register_session_ix(
    ctx: &TestCtx,
    session_pubkey: Pubkey,
    agent_token_account: Pubkey,
    ttl_seconds: i64,
) -> Instruction {
    let session_key = derive_session_pda(ctx, &session_pubkey);
    Instruction::new_with_bytes(
        ctx.program_id,
        &x402shield_vault::instruction::RegisterSession {
            session_pubkey,
            ttl_seconds,
        }
        .data(),
        x402shield_vault::accounts::RegisterSession {
            owner: ctx.owner.pubkey(),
            policy_vault: ctx.policy_vault,
            session_key,
            agent_token_account,
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    )
}

fn create_and_delegate_agent_ata(
    svm: &mut LiteSVM,
    ctx: &TestCtx,
    session_signer: &Keypair,
    delegate_amount: u64,
) {
    let agent_ata = get_associated_token_address(&session_signer.pubkey(), &DEVNET_USDC_MINT);
    let create_ata_ix = create_associated_token_account(
        &ctx.proxy_fee_payer.pubkey(),
        &session_signer.pubkey(),
        &DEVNET_USDC_MINT,
        &TOKEN_PROGRAM_ID,
    );
    let approve_ix = approve(
        &TOKEN_PROGRAM_ID,
        &agent_ata,
        &ctx.policy_vault,
        &session_signer.pubkey(),
        &[],
        delegate_amount,
    )
    .unwrap();
    send_tx(
        svm,
        &[create_ata_ix, approve_ix],
        &ctx.proxy_fee_payer.pubkey(),
        &[&ctx.proxy_fee_payer, session_signer],
    )
    .unwrap();
}

fn drip_exact_ix(
    ctx: &TestCtx,
    session_signer: &Pubkey,
    session_key: Pubkey,
    agent_token_account: Pubkey,
    amount: u64,
    pay_to: Pubkey,
) -> Instruction {
    Instruction::new_with_bytes(
        ctx.program_id,
        &x402shield_vault::instruction::DripExact { amount, pay_to }.data(),
        x402shield_vault::accounts::DripExact {
            session_signer: *session_signer,
            policy_vault: ctx.policy_vault,
            session_key,
            vault_token_account: ctx.vault_usdc_ata,
            agent_token_account,
            mint: DEVNET_USDC_MINT,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
    )
}

fn request_escalation_ix(
    ctx: &TestCtx,
    session_signer: &Pubkey,
    session_key: Pubkey,
    escalation_request: Pubkey,
    amount: u64,
    pay_to: Pubkey,
    reason_code: u8,
    v12_exploit: u8,
) -> Instruction {
    Instruction::new_with_bytes(
        ctx.program_id,
        &x402shield_vault::instruction::RequestEscalation {
            amount,
            pay_to,
            reason_code,
            v12_exploit,
        }
        .data(),
        x402shield_vault::accounts::RequestEscalation {
            session_signer: *session_signer,
            proxy_fee_payer: ctx.proxy_fee_payer.pubkey(),
            policy_vault: ctx.policy_vault,
            session_key,
            escalation_request,
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    )
}

fn approve_override_ix(
    ctx: &TestCtx,
    session_key: Pubkey,
    escalation_request: Pubkey,
    agent_token_account: Pubkey,
) -> Instruction {
    Instruction::new_with_bytes(
        ctx.program_id,
        &x402shield_vault::instruction::ApproveOverride {}.data(),
        x402shield_vault::accounts::ApproveOverride {
            owner: ctx.owner.pubkey(),
            policy_vault: ctx.policy_vault,
            session_key,
            escalation_request,
            vault_token_account: ctx.vault_usdc_ata,
            agent_token_account,
            mint: DEVNET_USDC_MINT,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
    )
}

fn kill_session_ix(
    ctx: &TestCtx,
    session_key: Pubkey,
    agent_token_account: Pubkey,
) -> Instruction {
    Instruction::new_with_bytes(
        ctx.program_id,
        &x402shield_vault::instruction::KillSession {}.data(),
        x402shield_vault::accounts::KillSession {
            owner: ctx.owner.pubkey(),
            policy_vault: ctx.policy_vault,
            session_key,
            vault_token_account: ctx.vault_usdc_ata,
            agent_token_account,
            mint: DEVNET_USDC_MINT,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
    )
}

#[test]
fn test_init_deposit_withdraw_update_policy_and_byte_sizes() {
    let (mut svm, ctx) = setup_env();
    let merchant_a = Keypair::new().pubkey();

    let bad_cap_ix = init_vault_ix(&ctx, 0, 5_000_000, vec![]);
    assert_policy_error(
        send_tx(&mut svm, &[bad_cap_ix], &ctx.owner.pubkey(), &[&ctx.owner]),
        PolicyViolation::InvalidPolicyParams,
    );

    let bad_hourly_ix = init_vault_ix(&ctx, 1_000_000, 500_000, vec![]);
    assert_policy_error(
        send_tx(&mut svm, &[bad_hourly_ix], &ctx.owner.pubkey(), &[&ctx.owner]),
        PolicyViolation::InvalidPolicyParams,
    );

    let ix = init_vault_ix(
        &ctx,
        DEFAULT_PER_TX_CAP,
        DEFAULT_HOURLY_CAP,
        vec![MerchantEntry {
            pay_to: merchant_a,
            is_enabled: true,
        }],
    );
    send_tx(&mut svm, &[ix], &ctx.owner.pubkey(), &[&ctx.owner]).unwrap();

    let raw_vault = svm.get_account(&ctx.policy_vault).unwrap();
    assert_eq!(raw_vault.data.len(), POLICY_VAULT_ACCOUNT_SIZE);
    let vault: PolicyVault = read_account(&svm, &ctx.policy_vault);
    assert_eq!(vault.owner, ctx.owner.pubkey());
    assert_eq!(vault.mint, DEVNET_USDC_MINT);
    assert_eq!(vault.per_tx_cap, 500_000);
    assert_eq!(vault.hourly_cap, 5_000_000);
    assert_eq!(vault.allowlist_len, 1);
    assert_eq!(vault.active_session, Pubkey::default());

    send_tx(
        &mut svm,
        &[deposit_ix(&ctx, 50_000_000)],
        &ctx.owner.pubkey(),
        &[&ctx.owner],
    )
    .unwrap();
    assert_eq!(read_token_account(&svm, &ctx.vault_usdc_ata).amount, 50_000_000);
    assert_eq!(read_token_account(&svm, &ctx.user_usdc_ata).amount, 50_000_000);

    send_tx(
        &mut svm,
        &[withdraw_ix(&ctx, 10_000_000)],
        &ctx.owner.pubkey(),
        &[&ctx.owner],
    )
    .unwrap();
    assert_eq!(read_token_account(&svm, &ctx.vault_usdc_ata).amount, 40_000_000);
    assert_eq!(read_token_account(&svm, &ctx.user_usdc_ata).amount, 60_000_000);

    // Non-owner cannot mutate policy or withdraw
    let attacker = Keypair::new();
    svm.airdrop(&attacker.pubkey(), 1_000_000_000).unwrap();
    let forged_update = Instruction::new_with_bytes(
        ctx.program_id,
        &x402shield_vault::instruction::UpdatePolicy {
            per_tx_cap: 99_000_000,
            hourly_cap: 99_000_000,
            allowlist: vec![],
        }
        .data(),
        x402shield_vault::accounts::UpdatePolicy {
            owner: attacker.pubkey(),
            policy_vault: ctx.policy_vault,
        }
        .to_account_metas(None),
    );
    assert!(send_tx(&mut svm, &[forged_update], &attacker.pubkey(), &[&attacker]).is_err());

    let dup_ix = update_policy_ix(
        &ctx,
        500_000,
        5_000_000,
        vec![
            MerchantEntry { pay_to: merchant_a, is_enabled: true },
            MerchantEntry { pay_to: merchant_a, is_enabled: false },
        ],
    );
    assert_policy_error(
        send_tx(&mut svm, &[dup_ix], &ctx.owner.pubkey(), &[&ctx.owner]),
        PolicyViolation::InvalidPolicyParams,
    );

    let default_ix = update_policy_ix(
        &ctx,
        500_000,
        5_000_000,
        vec![MerchantEntry { pay_to: Pubkey::default(), is_enabled: true }],
    );
    assert_policy_error(
        send_tx(&mut svm, &[default_ix], &ctx.owner.pubkey(), &[&ctx.owner]),
        PolicyViolation::InvalidPolicyParams,
    );
}

#[test]
fn test_register_session_unchecked_ata_and_active_guard() {
    let (mut svm, ctx) = setup_env();
    send_tx(
        &mut svm,
        &[init_vault_ix(&ctx, DEFAULT_PER_TX_CAP, DEFAULT_HOURLY_CAP, vec![])],
        &ctx.owner.pubkey(),
        &[&ctx.owner],
    )
    .unwrap();

    let session_1 = Keypair::new();
    let wrong_ata = Keypair::new().pubkey();
    let bad_ix = register_session_ix(&ctx, session_1.pubkey(), wrong_ata, 86_400);
    assert_policy_error(
        send_tx(&mut svm, &[bad_ix], &ctx.owner.pubkey(), &[&ctx.owner]),
        PolicyViolation::InvalidTokenAccount,
    );

    let agent_ata_1 = get_associated_token_address(&session_1.pubkey(), &DEVNET_USDC_MINT);
    let ok_ix = register_session_ix(&ctx, session_1.pubkey(), agent_ata_1, 86_400);
    send_tx(&mut svm, &[ok_ix], &ctx.owner.pubkey(), &[&ctx.owner]).unwrap();

    let session_1_pda = derive_session_pda(&ctx, &session_1.pubkey());
    let raw_session = svm.get_account(&session_1_pda).unwrap();
    assert_eq!(raw_session.data.len(), SESSION_KEY_ACCOUNT_SIZE);

    let vault: PolicyVault = read_account(&svm, &ctx.policy_vault);
    assert_eq!(vault.active_session, session_1_pda);
    assert_eq!(vault.session_counter, 1);

    let session_2 = Keypair::new();
    let agent_ata_2 = get_associated_token_address(&session_2.pubkey(), &DEVNET_USDC_MINT);
    let dup_session_ix = register_session_ix(&ctx, session_2.pubkey(), agent_ata_2, 86_400);
    assert_policy_error(
        send_tx(&mut svm, &[dup_session_ix], &ctx.owner.pubkey(), &[&ctx.owner]),
        PolicyViolation::ActiveSessionExists,
    );
}

#[test]
fn test_drip_exact_all_11_ordered_checks_and_rollover() {
    let (mut svm, ctx) = setup_env();
    let merchant_ok = Keypair::new().pubkey();
    let merchant_paused = Keypair::new().pubkey();
    let merchant_unknown = Keypair::new().pubkey();

    send_tx(
        &mut svm,
        &[
            init_vault_ix(
                &ctx,
                500_000,
                900_000,
                vec![
                    MerchantEntry { pay_to: merchant_ok, is_enabled: true },
                    MerchantEntry { pay_to: merchant_paused, is_enabled: false },
                ],
            ),
            deposit_ix(&ctx, 700_000),
        ],
        &ctx.owner.pubkey(),
        &[&ctx.owner],
    )
    .unwrap();

    let session = Keypair::new();
    let session_pda = derive_session_pda(&ctx, &session.pubkey());
    let agent_ata = get_associated_token_address(&session.pubkey(), &DEVNET_USDC_MINT);

    send_tx(
        &mut svm,
        &[register_session_ix(&ctx, session.pubkey(), agent_ata, 600)],
        &ctx.owner.pubkey(),
        &[&ctx.owner],
    )
    .unwrap();

    let pause_ix = Instruction::new_with_bytes(
        ctx.program_id,
        &x402shield_vault::instruction::SetSessionPaused { paused: true }.data(),
        x402shield_vault::accounts::SetSessionPaused {
            owner: ctx.owner.pubkey(),
            policy_vault: ctx.policy_vault,
            session_key: session_pda,
        }
        .to_account_metas(None),
    );
    send_tx(&mut svm, &[pause_ix], &ctx.owner.pubkey(), &[&ctx.owner]).unwrap();
    advance_clock(&mut svm, 700);

    // Check #2 (SessionPaused) wins over #3/#4/#5
    assert_policy_error(
        send_tx(
            &mut svm,
            &[drip_exact_ix(&ctx, &session.pubkey(), session_pda, agent_ata, 0, merchant_unknown)],
            &ctx.proxy_fee_payer.pubkey(),
            &[&ctx.proxy_fee_payer, &session],
        ),
        PolicyViolation::SessionPaused,
    );

    let unpause_ix = Instruction::new_with_bytes(
        ctx.program_id,
        &x402shield_vault::instruction::SetSessionPaused { paused: false }.data(),
        x402shield_vault::accounts::SetSessionPaused {
            owner: ctx.owner.pubkey(),
            policy_vault: ctx.policy_vault,
            session_key: session_pda,
        }
        .to_account_metas(None),
    );
    send_tx(&mut svm, &[unpause_ix], &ctx.owner.pubkey(), &[&ctx.owner]).unwrap();

    // Check #3 (SessionExpired) wins over #4/#5
    assert_policy_error(
        send_tx(
            &mut svm,
            &[drip_exact_ix(&ctx, &session.pubkey(), session_pda, agent_ata, 0, merchant_unknown)],
            &ctx.proxy_fee_payer.pubkey(),
            &[&ctx.proxy_fee_payer, &session],
        ),
        PolicyViolation::SessionExpired,
    );

    send_tx(
        &mut svm,
        &[kill_session_ix(&ctx, session_pda, agent_ata)],
        &ctx.owner.pubkey(),
        &[&ctx.owner],
    )
    .unwrap();

    // Check #1 (SessionRevoked) on killed session
    assert_policy_error(
        send_tx(
            &mut svm,
            &[drip_exact_ix(&ctx, &session.pubkey(), session_pda, agent_ata, 0, merchant_unknown)],
            &ctx.proxy_fee_payer.pubkey(),
            &[&ctx.proxy_fee_payer, &session],
        ),
        PolicyViolation::SessionRevoked,
    );

    let session2 = Keypair::new();
    let session2_pda = derive_session_pda(&ctx, &session2.pubkey());
    let agent_ata2 = get_associated_token_address(&session2.pubkey(), &DEVNET_USDC_MINT);
    send_tx(
        &mut svm,
        &[register_session_ix(&ctx, session2.pubkey(), agent_ata2, 86_400)],
        &ctx.owner.pubkey(),
        &[&ctx.owner],
    )
    .unwrap();

    // Check #4 (InvalidAmount) wins over uninitialized ATA (#5)
    assert_policy_error(
        send_tx(
            &mut svm,
            &[drip_exact_ix(&ctx, &session2.pubkey(), session2_pda, agent_ata2, 0, merchant_unknown)],
            &ctx.proxy_fee_payer.pubkey(),
            &[&ctx.proxy_fee_payer, &session2],
        ),
        PolicyViolation::InvalidAmount,
    );

    // Check #5 (MissingOrInsufficientDelegate) when ATA does not exist yet
    assert_policy_error(
        send_tx(
            &mut svm,
            &[drip_exact_ix(&ctx, &session2.pubkey(), session2_pda, agent_ata2, 600_000, merchant_unknown)],
            &ctx.proxy_fee_payer.pubkey(),
            &[&ctx.proxy_fee_payer, &session2],
        ),
        PolicyViolation::MissingOrInsufficientDelegate,
    );

    // Check #5 (MissingOrInsufficientDelegate) when allowance < amount
    create_and_delegate_agent_ata(&mut svm, &ctx, &session2, 5_000);
    assert_policy_error(
        send_tx(
            &mut svm,
            &[drip_exact_ix(&ctx, &session2.pubkey(), session2_pda, agent_ata2, 10_000, merchant_ok)],
            &ctx.proxy_fee_payer.pubkey(),
            &[&ctx.proxy_fee_payer, &session2],
        ),
        PolicyViolation::MissingOrInsufficientDelegate,
    );

    // Check #6 (AgentHasResidualDust) wins over #7/#10
    let approve_max_ix = approve(
        &TOKEN_PROGRAM_ID,
        &agent_ata2,
        &ctx.policy_vault,
        &session2.pubkey(),
        &[],
        u64::MAX,
    )
    .unwrap();
    let dust_ix = mint_to(
        &TOKEN_PROGRAM_ID,
        &DEVNET_USDC_MINT,
        &agent_ata2,
        &ctx.mint_authority.pubkey(),
        &[],
        1_000,
    )
    .unwrap();
    send_tx(
        &mut svm,
        &[approve_max_ix, dust_ix],
        &ctx.proxy_fee_payer.pubkey(),
        &[&ctx.proxy_fee_payer, &session2, &ctx.mint_authority],
    )
    .unwrap();

    assert_policy_error(
        send_tx(
            &mut svm,
            &[drip_exact_ix(&ctx, &session2.pubkey(), session2_pda, agent_ata2, 600_000, merchant_unknown)],
            &ctx.proxy_fee_payer.pubkey(),
            &[&ctx.proxy_fee_payer, &session2],
        ),
        PolicyViolation::AgentHasResidualDust,
    );

    let merchant_ata = get_associated_token_address(&merchant_ok, &DEVNET_USDC_MINT);
    let create_merchant_ata_ix = create_associated_token_account(
        &ctx.proxy_fee_payer.pubkey(),
        &merchant_ok,
        &DEVNET_USDC_MINT,
        &TOKEN_PROGRAM_ID,
    );
    let clear_dust_ix = transfer_checked(
        &TOKEN_PROGRAM_ID,
        &agent_ata2,
        &DEVNET_USDC_MINT,
        &merchant_ata,
        &session2.pubkey(),
        &[],
        1_000,
        USDC_DECIMALS,
    )
    .unwrap();
    send_tx(
        &mut svm,
        &[create_merchant_ata_ix, clear_dust_ix],
        &ctx.proxy_fee_payer.pubkey(),
        &[&ctx.proxy_fee_payer, &session2],
    )
    .unwrap();

    // Check #7 (ExceedsPerTxCap) wins over #10 (MerchantNotAllowlisted)
    assert_policy_error(
        send_tx(
            &mut svm,
            &[drip_exact_ix(&ctx, &session2.pubkey(), session2_pda, agent_ata2, 500_001, merchant_unknown)],
            &ctx.proxy_fee_payer.pubkey(),
            &[&ctx.proxy_fee_payer, &session2],
        ),
        PolicyViolation::ExceedsPerTxCap,
    );

    // Successful drip #1: 500_000 ($0.50), then settle to merchant_ata
    send_tx(
        &mut svm,
        &[drip_exact_ix(&ctx, &session2.pubkey(), session2_pda, agent_ata2, 500_000, merchant_ok)],
        &ctx.proxy_fee_payer.pubkey(),
        &[&ctx.proxy_fee_payer, &session2],
    )
    .unwrap();
    assert_eq!(read_token_account(&svm, &agent_ata2).amount, 500_000);
    let settle_ix = transfer_checked(
        &TOKEN_PROGRAM_ID,
        &agent_ata2,
        &DEVNET_USDC_MINT,
        &merchant_ata,
        &session2.pubkey(),
        &[],
        500_000,
        USDC_DECIMALS,
    )
    .unwrap();
    send_tx(
        &mut svm,
        &[settle_ix],
        &ctx.proxy_fee_payer.pubkey(),
        &[&ctx.proxy_fee_payer, &session2],
    )
    .unwrap();

    // Check #9 (ExceedsHourlyCap): 500_000 + 450_000 > 900_000 wins over #10
    assert_policy_error(
        send_tx(
            &mut svm,
            &[drip_exact_ix(&ctx, &session2.pubkey(), session2_pda, agent_ata2, 450_000, merchant_unknown)],
            &ctx.proxy_fee_payer.pubkey(),
            &[&ctx.proxy_fee_payer, &session2],
        ),
        PolicyViolation::ExceedsHourlyCap,
    );

    // Check #10: MerchantNotAllowlisted & MerchantPaused
    assert_policy_error(
        send_tx(
            &mut svm,
            &[drip_exact_ix(&ctx, &session2.pubkey(), session2_pda, agent_ata2, 300_000, merchant_unknown)],
            &ctx.proxy_fee_payer.pubkey(),
            &[&ctx.proxy_fee_payer, &session2],
        ),
        PolicyViolation::MerchantNotAllowlisted,
    );
    assert_policy_error(
        send_tx(
            &mut svm,
            &[drip_exact_ix(&ctx, &session2.pubkey(), session2_pda, agent_ata2, 300_000, merchant_paused)],
            &ctx.proxy_fee_payer.pubkey(),
            &[&ctx.proxy_fee_payer, &session2],
        ),
        PolicyViolation::MerchantPaused,
    );

    // Check #11: InsufficientVaultBalance (200_000 left in vault, 300_000 requested <= 400_000 remaining hourly cap)
    assert_policy_error(
        send_tx(
            &mut svm,
            &[drip_exact_ix(&ctx, &session2.pubkey(), session2_pda, agent_ata2, 300_000, merchant_ok)],
            &ctx.proxy_fee_payer.pubkey(),
            &[&ctx.proxy_fee_payer, &session2],
        ),
        PolicyViolation::InsufficientVaultBalance,
    );

    // Deposit and advance Clock by 3600s -> Check #8 rolling window rollover
    send_tx(
        &mut svm,
        &[deposit_ix(&ctx, 1_000_000)],
        &ctx.owner.pubkey(),
        &[&ctx.owner],
    )
    .unwrap();
    let rolled_ts = advance_clock(&mut svm, WINDOW_SECONDS);
    send_tx(
        &mut svm,
        &[drip_exact_ix(&ctx, &session2.pubkey(), session2_pda, agent_ata2, 500_000, merchant_ok)],
        &ctx.proxy_fee_payer.pubkey(),
        &[&ctx.proxy_fee_payer, &session2],
    )
    .unwrap();

    let vault_after: PolicyVault = read_account(&svm, &ctx.policy_vault);
    assert_eq!(vault_after.hourly_spent, 500_000);
    assert_eq!(vault_after.window_start_ts, rolled_ts);
    let session_after: SessionKey = read_account(&svm, &session2_pda);
    assert_eq!(session_after.session_spent, 1_000_000);
}

#[test]
fn test_escalation_override_v12_forbidden_and_195s_expiry() {
    let (mut svm, ctx) = setup_env();
    let unallowlisted_merchant = Keypair::new().pubkey();

    send_tx(
        &mut svm,
        &[
            init_vault_ix(&ctx, DEFAULT_PER_TX_CAP, 1_000_000, vec![]),
            deposit_ix(&ctx, 50_000_000),
        ],
        &ctx.owner.pubkey(),
        &[&ctx.owner],
    )
    .unwrap();

    let session = Keypair::new();
    let session_pda = derive_session_pda(&ctx, &session.pubkey());
    let agent_ata = get_associated_token_address(&session.pubkey(), &DEVNET_USDC_MINT);
    send_tx(
        &mut svm,
        &[register_session_ix(&ctx, session.pubkey(), agent_ata, 86_400)],
        &ctx.owner.pubkey(),
        &[&ctx.owner],
    )
    .unwrap();
    create_and_delegate_agent_ata(&mut svm, &ctx, &session, u64::MAX);

    let esc_0 = derive_escalation_pda(&ctx, &session_pda, 0);
    assert_policy_error(
        send_tx(
            &mut svm,
            &[request_escalation_ix(
                &ctx,
                &session.pubkey(),
                session_pda,
                esc_0,
                850_000,
                unallowlisted_merchant,
                REASON_V12_EXPLOIT,
                V12_NONE,
            )],
            &ctx.proxy_fee_payer.pubkey(),
            &[&ctx.proxy_fee_payer, &session],
        ),
        PolicyViolation::InvalidEscalationParams,
    );
    assert_policy_error(
        send_tx(
            &mut svm,
            &[request_escalation_ix(
                &ctx,
                &session.pubkey(),
                session_pda,
                esc_0,
                850_000,
                unallowlisted_merchant,
                REASON_EXCEEDS_PER_TX_CAP,
                V12_SIWX_ORIGIN_MISMATCH,
            )],
            &ctx.proxy_fee_payer.pubkey(),
            &[&ctx.proxy_fee_payer, &session],
        ),
        PolicyViolation::InvalidEscalationParams,
    );

    // 1) V12 escalation (nonce 0) -> approve_override strictly forbidden (V12OverrideForbidden)
    send_tx(
        &mut svm,
        &[request_escalation_ix(
            &ctx,
            &session.pubkey(),
            session_pda,
            esc_0,
            25_000_000,
            unallowlisted_merchant,
            REASON_V12_EXPLOIT,
            V12_APPROVE_CHECKED_SPOOF,
        )],
        &ctx.proxy_fee_payer.pubkey(),
        &[&ctx.proxy_fee_payer, &session],
    )
    .unwrap();

    let raw_esc = svm.get_account(&esc_0).unwrap();
    assert_eq!(raw_esc.data.len(), ESCALATION_REQUEST_ACCOUNT_SIZE);
    let esc_data: EscalationRequest = read_account(&svm, &esc_0);
    assert_eq!(esc_data.nonce, 0);
    assert_eq!(esc_data.expires_at, esc_data.created_at + ESCALATION_TTL_SECONDS);
    assert_eq!(esc_data.status, ESCALATION_STATUS_PENDING);

    assert_policy_error(
        send_tx(
            &mut svm,
            &[approve_override_ix(&ctx, session_pda, esc_0, agent_ata)],
            &ctx.owner.pubkey(),
            &[&ctx.owner],
        ),
        PolicyViolation::V12OverrideForbidden,
    );

    // 2) Clean escalation (nonce 1) expires after 195s (+196s -> EscalationExpired)
    let esc_1 = derive_escalation_pda(&ctx, &session_pda, 1);
    send_tx(
        &mut svm,
        &[request_escalation_ix(
            &ctx,
            &session.pubkey(),
            session_pda,
            esc_1,
            850_000,
            unallowlisted_merchant,
            REASON_MERCHANT_NOT_ALLOWLISTED,
            V12_NONE,
        )],
        &ctx.proxy_fee_payer.pubkey(),
        &[&ctx.proxy_fee_payer, &session],
    )
    .unwrap();
    advance_clock(&mut svm, ESCALATION_TTL_SECONDS + 1);
    assert_policy_error(
        send_tx(
            &mut svm,
            &[approve_override_ix(&ctx, session_pda, esc_1, agent_ata)],
            &ctx.owner.pubkey(),
            &[&ctx.owner],
        ),
        PolicyViolation::EscalationExpired,
    );

    // 3) Clean over-limit & unallowlisted escalation (nonce 2) approved at exact +195s boundary
    let esc_2 = derive_escalation_pda(&ctx, &session_pda, 2);
    send_tx(
        &mut svm,
        &[request_escalation_ix(
            &ctx,
            &session.pubkey(),
            session_pda,
            esc_2,
            1_200_000,
            unallowlisted_merchant,
            REASON_EXCEEDS_PER_TX_CAP,
            V12_NONE,
        )],
        &ctx.proxy_fee_payer.pubkey(),
        &[&ctx.proxy_fee_payer, &session],
    )
    .unwrap();

    advance_clock(&mut svm, ESCALATION_TTL_SECONDS);
    send_tx(
        &mut svm,
        &[approve_override_ix(&ctx, session_pda, esc_2, agent_ata)],
        &ctx.owner.pubkey(),
        &[&ctx.owner],
    )
    .unwrap();

    let esc_2_after: EscalationRequest = read_account(&svm, &esc_2);
    assert_eq!(esc_2_after.status, ESCALATION_STATUS_APPROVED_EXECUTED);
    assert_eq!(read_token_account(&svm, &agent_ata).amount, 1_200_000);
    let vault_after: PolicyVault = read_account(&svm, &ctx.policy_vault);
    assert_eq!(vault_after.hourly_spent, 1_200_000);

    // Replay of already executed escalation fails with EscalationNotPending
    assert_policy_error(
        send_tx(
            &mut svm,
            &[approve_override_ix(&ctx, session_pda, esc_2, agent_ata)],
            &ctx.owner.pubkey(),
            &[&ctx.owner],
        ),
        PolicyViolation::EscalationNotPending,
    );

    // 4) Residual dust blocks a subsequent approve_override
    let esc_3 = derive_escalation_pda(&ctx, &session_pda, 3);
    send_tx(
        &mut svm,
        &[request_escalation_ix(
            &ctx,
            &session.pubkey(),
            session_pda,
            esc_3,
            850_000,
            unallowlisted_merchant,
            REASON_EXCEEDS_PER_TX_CAP,
            V12_NONE,
        )],
        &ctx.proxy_fee_payer.pubkey(),
        &[&ctx.proxy_fee_payer, &session],
    )
    .unwrap();
    assert_policy_error(
        send_tx(
            &mut svm,
            &[approve_override_ix(&ctx, session_pda, esc_3, agent_ata)],
            &ctx.owner.pubkey(),
            &[&ctx.owner],
        ),
        PolicyViolation::AgentHasResidualDust,
    );
}

#[test]
fn test_kill_session_sweep_edge_cases() {
    let (mut svm, ctx) = setup_env();
    let merchant = Keypair::new().pubkey();

    send_tx(
        &mut svm,
        &[
            init_vault_ix(
                &ctx,
                DEFAULT_PER_TX_CAP,
                DEFAULT_HOURLY_CAP,
                vec![MerchantEntry { pay_to: merchant, is_enabled: true }],
            ),
            deposit_ix(&ctx, 10_000_000),
        ],
        &ctx.owner.pubkey(),
        &[&ctx.owner],
    )
    .unwrap();

    // Case A: Missing / uninitialized agent_token_account -> kill_session succeeds without reverting
    let s1 = Keypair::new();
    let s1_pda = derive_session_pda(&ctx, &s1.pubkey());
    let s1_ata = get_associated_token_address(&s1.pubkey(), &DEVNET_USDC_MINT);
    send_tx(
        &mut svm,
        &[register_session_ix(&ctx, s1.pubkey(), s1_ata, 86_400)],
        &ctx.owner.pubkey(),
        &[&ctx.owner],
    )
    .unwrap();
    send_tx(
        &mut svm,
        &[kill_session_ix(&ctx, s1_pda, s1_ata)],
        &ctx.owner.pubkey(),
        &[&ctx.owner],
    )
    .unwrap();
    let s1_after: SessionKey = read_account(&svm, &s1_pda);
    assert!(!s1_after.is_active);
    assert_eq!(s1_after.swept_on_kill, 0);
    assert!(s1_after.killed_at > 0);
    assert_eq!(
        read_account::<PolicyVault>(&svm, &ctx.policy_vault).active_session,
        Pubkey::default()
    );

    // Case B: Mid-drip stall leaving 10_000 atomic USDC dust -> full sweep back to vault_usdc_ata
    let s2 = Keypair::new();
    let s2_pda = derive_session_pda(&ctx, &s2.pubkey());
    let s2_ata = get_associated_token_address(&s2.pubkey(), &DEVNET_USDC_MINT);
    send_tx(
        &mut svm,
        &[register_session_ix(&ctx, s2.pubkey(), s2_ata, 86_400)],
        &ctx.owner.pubkey(),
        &[&ctx.owner],
    )
    .unwrap();
    create_and_delegate_agent_ata(&mut svm, &ctx, &s2, u64::MAX);
    send_tx(
        &mut svm,
        &[drip_exact_ix(&ctx, &s2.pubkey(), s2_pda, s2_ata, 10_000, merchant)],
        &ctx.proxy_fee_payer.pubkey(),
        &[&ctx.proxy_fee_payer, &s2],
    )
    .unwrap();
    assert_eq!(read_token_account(&svm, &ctx.vault_usdc_ata).amount, 9_990_000);
    assert_eq!(read_token_account(&svm, &s2_ata).amount, 10_000);

    let s2_esc = derive_escalation_pda(&ctx, &s2_pda, 0);
    send_tx(
        &mut svm,
        &[request_escalation_ix(
            &ctx,
            &s2.pubkey(),
            s2_pda,
            s2_esc,
            850_000,
            merchant,
            REASON_EXCEEDS_PER_TX_CAP,
            V12_NONE,
        )],
        &ctx.proxy_fee_payer.pubkey(),
        &[&ctx.proxy_fee_payer, &s2],
    )
    .unwrap();

    send_tx(
        &mut svm,
        &[kill_session_ix(&ctx, s2_pda, s2_ata)],
        &ctx.owner.pubkey(),
        &[&ctx.owner],
    )
    .unwrap();

    let s2_after: SessionKey = read_account(&svm, &s2_pda);
    assert!(!s2_after.is_active);
    assert_eq!(s2_after.swept_on_kill, 10_000);
    assert_eq!(read_token_account(&svm, &s2_ata).amount, 0);
    assert_eq!(read_token_account(&svm, &ctx.vault_usdc_ata).amount, 10_000_000);
    assert_eq!(svm.get_account(&s2_pda).unwrap().data.len(), SESSION_KEY_ACCOUNT_SIZE);
    assert_policy_error(
        send_tx(
            &mut svm,
            &[approve_override_ix(&ctx, s2_pda, s2_esc, s2_ata)],
            &ctx.owner.pubkey(),
            &[&ctx.owner],
        ),
        PolicyViolation::SessionRevoked,
    );

    // Case C: Partial delegate allowance (dust = 50_000, delegated_amount = 20_000) -> sweeps min = 20_000
    let s3 = Keypair::new();
    let s3_pda = derive_session_pda(&ctx, &s3.pubkey());
    let s3_ata = get_associated_token_address(&s3.pubkey(), &DEVNET_USDC_MINT);
    send_tx(
        &mut svm,
        &[register_session_ix(&ctx, s3.pubkey(), s3_ata, 86_400)],
        &ctx.owner.pubkey(),
        &[&ctx.owner],
    )
    .unwrap();
    create_and_delegate_agent_ata(&mut svm, &ctx, &s3, 20_000);
    let mint_50k = mint_to(
        &TOKEN_PROGRAM_ID,
        &DEVNET_USDC_MINT,
        &s3_ata,
        &ctx.mint_authority.pubkey(),
        &[],
        50_000,
    )
    .unwrap();
    send_tx(
        &mut svm,
        &[mint_50k],
        &ctx.proxy_fee_payer.pubkey(),
        &[&ctx.proxy_fee_payer, &ctx.mint_authority],
    )
    .unwrap();
    send_tx(
        &mut svm,
        &[kill_session_ix(&ctx, s3_pda, s3_ata)],
        &ctx.owner.pubkey(),
        &[&ctx.owner],
    )
    .unwrap();
    let s3_after: SessionKey = read_account(&svm, &s3_pda);
    assert!(!s3_after.is_active);
    assert_eq!(s3_after.swept_on_kill, 20_000);
    assert_eq!(read_token_account(&svm, &s3_ata).amount, 30_000);
    assert_eq!(read_token_account(&svm, &ctx.vault_usdc_ata).amount, 10_020_000);

    // Case D: Externally revoked delegate with 50_000 dust -> kill_session STILL succeeds, swept_on_kill = 0
    let s4 = Keypair::new();
    let s4_pda = derive_session_pda(&ctx, &s4.pubkey());
    let s4_ata = get_associated_token_address(&s4.pubkey(), &DEVNET_USDC_MINT);
    send_tx(
        &mut svm,
        &[register_session_ix(&ctx, s4.pubkey(), s4_ata, 86_400)],
        &ctx.owner.pubkey(),
        &[&ctx.owner],
    )
    .unwrap();
    create_and_delegate_agent_ata(&mut svm, &ctx, &s4, u64::MAX);
    let mint_50k_s4 = mint_to(
        &TOKEN_PROGRAM_ID,
        &DEVNET_USDC_MINT,
        &s4_ata,
        &ctx.mint_authority.pubkey(),
        &[],
        50_000,
    )
    .unwrap();
    let revoke_ix = revoke(&TOKEN_PROGRAM_ID, &s4_ata, &s4.pubkey(), &[]).unwrap();
    send_tx(
        &mut svm,
        &[mint_50k_s4, revoke_ix],
        &ctx.proxy_fee_payer.pubkey(),
        &[&ctx.proxy_fee_payer, &ctx.mint_authority, &s4],
    )
    .unwrap();
    send_tx(
        &mut svm,
        &[kill_session_ix(&ctx, s4_pda, s4_ata)],
        &ctx.owner.pubkey(),
        &[&ctx.owner],
    )
    .unwrap();
    let s4_after: SessionKey = read_account(&svm, &s4_pda);
    assert!(!s4_after.is_active);
    assert_eq!(s4_after.swept_on_kill, 0);
    assert_eq!(read_token_account(&svm, &s4_ata).amount, 50_000);
    assert_eq!(
        read_account::<PolicyVault>(&svm, &ctx.policy_vault).session_counter,
        4
    );
}
