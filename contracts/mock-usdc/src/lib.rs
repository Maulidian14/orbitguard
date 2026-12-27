#![no_std]
use soroban_sdk::{contract, contractimpl, contracttype, Address, Env, String};
#[contracttype] #[derive(Clone)] enum K{Admin,Balance(Address),Allowance(Address,Address)}
#[contract] pub struct MockUsdc;
#[contractimpl] impl MockUsdc{
 pub fn initialize(e:Env,admin:Address){ if e.storage().instance().has(&K::Admin){panic!("init")} e.storage().instance().set(&K::Admin,&admin); }
 pub fn mint(e:Env,to:Address,amount:i128){ let a:Address=e.storage().instance().get(&K::Admin).unwrap(); a.require_auth(); if amount<=0{panic!("amount")} let b=Self::balance(e.clone(),to.clone()); e.storage().persistent().set(&K::Balance(to),&(b+amount)); }
 pub fn balance(e:Env,id:Address)->i128{ e.storage().persistent().get(&K::Balance(id)).unwrap_or(0) }
 pub fn transfer(e:Env,from:Address,to:Address,amount:i128){ from.require_auth(); Self::spend(&e,&from,amount); let b=Self::balance(e.clone(),to.clone()); e.storage().persistent().set(&K::Balance(to),&(b+amount)); }
 pub fn approve(e:Env,from:Address,spender:Address,amount:i128,_exp:u32){ from.require_auth(); e.storage().persistent().set(&K::Allowance(from,spender),&amount); }
 pub fn allowance(e:Env,from:Address,spender:Address)->i128{ e.storage().persistent().get(&K::Allowance(from,spender)).unwrap_or(0) }
 pub fn transfer_from(e:Env,spender:Address,from:Address,to:Address,amount:i128){ spender.require_auth(); let al=Self::allowance(e.clone(),from.clone(),spender.clone()); if al<amount{panic!("allowance")} e.storage().persistent().set(&K::Allowance(from.clone(),spender),&(al-amount)); Self::spend(&e,&from,amount); let b=Self::balance(e.clone(),to.clone()); e.storage().persistent().set(&K::Balance(to),&(b+amount)); }
 pub fn burn(e:Env,from:Address,amount:i128){ from.require_auth(); Self::spend(&e,&from,amount); }
 pub fn decimals(_e:Env)->u32{7}
 pub fn name(e:Env)->String{String::from_str(&e,"Mock USDC")}
 pub fn symbol(e:Env)->String{String::from_str(&e,"USDC")}
 fn spend(e:&Env,from:&Address,amount:i128){ if amount<=0{panic!("amount")} let b=Self::balance(e.clone(),from.clone()); if b<amount{panic!("balance")} e.storage().persistent().set(&K::Balance(from.clone()),&(b-amount)); }
}
