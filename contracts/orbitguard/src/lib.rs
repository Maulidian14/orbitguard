#![no_std]
use soroban_sdk::{contract,contractimpl,contracttype,token,Address,Env,String,Symbol};
#[contracttype]#[derive(Clone,PartialEq,Debug)]pub enum BlockReason{Frozen,MerchantNotAllowed,DuplicateInvoice,InvalidAmount,ExceedsPerTx,ExceedsDailyLimit}
#[contracttype]#[derive(Clone,PartialEq,Debug)]pub enum PayStatus{Approved,Blocked(BlockReason)}
#[contracttype]#[derive(Clone)]pub struct State{pub owner:Address,pub agent:Address,pub token:Address,pub max_per_tx:i128,pub daily_limit:i128,pub spent_today:i128,pub window_start:u64,pub frozen:bool}
#[contracttype]#[derive(Clone)]enum K{State,Merchant(Address),Invoice(String)}
#[contract]pub struct OrbitGuard;
#[contractimpl]impl OrbitGuard{
 pub fn initialize(e:Env,owner:Address,agent:Address,token:Address,max_per_tx:i128,daily_limit:i128){
  if e.storage().instance().has(&K::State){panic!("init")}
  let s=State{owner,agent,token,max_per_tx,daily_limit,spent_today:0,window_start:e.ledger().timestamp(),frozen:false};
  e.storage().instance().set(&K::State,&s);}
 fn st(e:&Env)->State{e.storage().instance().get(&K::State).unwrap()}
 fn save(e:&Env,s:&State){e.storage().instance().set(&K::State,s)}
 pub fn deposit(e:Env,amount:i128){let s=Self::st(&e);s.owner.require_auth();token::Client::new(&e,&s.token).transfer(&s.owner,&e.current_contract_address(),&amount);}
 pub fn withdraw(e:Env,amount:i128){let s=Self::st(&e);s.owner.require_auth();token::Client::new(&e,&s.token).transfer(&e.current_contract_address(),&s.owner,&amount);}
 pub fn set_policy(e:Env,max_per_tx:i128,daily_limit:i128){let mut s=Self::st(&e);s.owner.require_auth();s.max_per_tx=max_per_tx;s.daily_limit=daily_limit;Self::save(&e,&s);}
 pub fn set_merchant(e:Env,merchant:Address,allowed:bool){let s=Self::st(&e);s.owner.require_auth();e.storage().persistent().set(&K::Merchant(merchant),&allowed);}
 pub fn set_frozen(e:Env,frozen:bool){let mut s=Self::st(&e);s.owner.require_auth();s.frozen=frozen;Self::save(&e,&s);}
 pub fn get_state(e:Env)->State{Self::st(&e)}
 pub fn is_merchant_allowed(e:Env,m:Address)->bool{e.storage().persistent().get(&K::Merchant(m)).unwrap_or(false)}
 pub fn is_invoice_paid(e:Env,id:String)->bool{e.storage().persistent().get(&K::Invoice(id)).unwrap_or(false)}
 pub fn pay(e:Env,merchant:Address,amount:i128,invoice_id:String)->PayStatus{
  let mut s=Self::st(&e);s.agent.require_auth();
  let now=e.ledger().timestamp();
  if now>=s.window_start+86400{s.window_start=now;s.spent_today=0;Self::save(&e,&s);}
  let reason=if s.frozen{Some(BlockReason::Frozen)}
   else if amount<=0{Some(BlockReason::InvalidAmount)}
   else if !Self::is_merchant_allowed(e.clone(),merchant.clone()){Some(BlockReason::MerchantNotAllowed)}
   else if Self::is_invoice_paid(e.clone(),invoice_id.clone()){Some(BlockReason::DuplicateInvoice)}
   else if amount>s.max_per_tx{Some(BlockReason::ExceedsPerTx)}
   else if s.spent_today+amount>s.daily_limit{Some(BlockReason::ExceedsDailyLimit)}
   else{None};
  if let Some(r)=reason{
   e.events().publish((Symbol::new(&e,"PaymentBlocked"),invoice_id.clone()),(merchant,amount,r.clone()));
   return PayStatus::Blocked(r);}
  token::Client::new(&e,&s.token).transfer(&e.current_contract_address(),&merchant,&amount);
  e.storage().persistent().set(&K::Invoice(invoice_id.clone()),&true);
  s.spent_today+=amount;Self::save(&e,&s);
  e.events().publish((Symbol::new(&e,"PaymentApproved"),invoice_id.clone()),(merchant,amount));
  PayStatus::Approved}
}
#[cfg(test)]mod test;
