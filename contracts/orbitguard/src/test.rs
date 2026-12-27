use super::*;
use soroban_sdk::{testutils::Address as _, token, Address, Env, String};
struct F{env:Env,owner:Address,agent:Address,merch:Address,stranger:Address,guard:OrbitGuardClient<'static>,tok:token::Client<'static>}
fn setup()->F{
 let env=Env::default(); env.mock_all_auths();
 let owner=Address::generate(&env); let agent=Address::generate(&env);
 let merch=Address::generate(&env); let stranger=Address::generate(&env);
 let sac=env.register_stellar_asset_contract_v2(owner.clone());
 let tok=token::Client::new(&env,&sac.address());
 token::StellarAssetClient::new(&env,&sac.address()).mint(&owner,&100_0000000);
 let gid=env.register(OrbitGuard,());
 let guard=OrbitGuardClient::new(&env,&gid);
 guard.initialize(&owner,&agent,&sac.address(),&5_0000000,&10_0000000);
 guard.set_merchant(&merch,&true);
 guard.deposit(&100_0000000);
 // leak env refs via transmute lifetime hack avoided: clients borrow env; use static by leaking env clone? Instead return with env owned and clients referencing it is self-referential.
 // Workaround: forget env and reconstruct clients in tests is complex; we use unsafe extend.
 unsafe{ let env2:&'static Env=&*(&env as *const Env); let g=OrbitGuardClient::new(env2,&gid); let t=token::Client::new(env2,&sac.address()); core::mem::forget(env.clone()); F{env,owner,agent,merch,stranger,guard:g,tok:t} }
}
fn inv(f:&F,s:&str)->String{String::from_str(&f.env,s)}
fn vault(f:&F)->i128{f.tok.balance(&f.guard.address)}
#[test]fn valid(){let f=setup();assert_eq!(f.guard.pay(&f.merch,&3_0000000,&inv(&f,"i1")),PayStatus::Approved);assert_eq!(vault(&f),97_0000000);assert!(f.guard.is_invoice_paid(&inv(&f,"i1")));}
#[test]fn stranger_blocked(){let f=setup();assert_eq!(f.guard.pay(&f.stranger,&1_0000000,&inv(&f,"i2")),PayStatus::Blocked(BlockReason::MerchantNotAllowed));assert_eq!(vault(&f),100_0000000);}
#[test]fn per_tx_blocked(){let f=setup();assert_eq!(f.guard.pay(&f.merch,&6_0000000,&inv(&f,"i3")),PayStatus::Blocked(BlockReason::ExceedsPerTx));assert_eq!(vault(&f),100_0000000);}
#[test]fn daily_blocked(){let f=setup();f.guard.pay(&f.merch,&5_0000000,&inv(&f,"a"));f.guard.pay(&f.merch,&5_0000000,&inv(&f,"b"));assert_eq!(f.guard.pay(&f.merch,&1_0000000,&inv(&f,"c")),PayStatus::Blocked(BlockReason::ExceedsDailyLimit));assert_eq!(vault(&f),90_0000000);}
#[test]fn duplicate_blocked(){let f=setup();f.guard.pay(&f.merch,&1_0000000,&inv(&f,"dup"));assert_eq!(f.guard.pay(&f.merch,&1_0000000,&inv(&f,"dup")),PayStatus::Blocked(BlockReason::DuplicateInvoice));assert_eq!(vault(&f),99_0000000);}
#[test]fn frozen_blocked(){let f=setup();f.guard.set_frozen(&true);assert_eq!(f.guard.pay(&f.merch,&1_0000000,&inv(&f,"fz")),PayStatus::Blocked(BlockReason::Frozen));assert_eq!(vault(&f),100_0000000);}
#[test]fn agent_cannot_admin(){let f=setup();f.env.set_auths(&[]);assert!(f.guard.try_withdraw(&1_0000000).is_err());assert!(f.guard.try_set_policy(&99,&99).is_err());assert!(f.guard.try_set_frozen(&true).is_err());}
