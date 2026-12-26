# Inventory

Inventory management for a small shop: who works with the stock and what they are allowed to do.

## Language

**Employee**:
A person who works with the inventory and can log in. Every employee has exactly one role.
_Avoid_: User, account, staff member, worker

**Role**:
What an employee is allowed to do: either admin or storekeeper.
_Avoid_: Permission, group

**Admin**:
An employee who manages other employees, in addition to everything a storekeeper can do.
_Avoid_: Administrator account, superuser, owner

**Storekeeper**:
An employee who works with the stock but does not manage employees.
_Avoid_: Warehouse worker, clerk

**Deactivated employee**:
An employee who can no longer log in but whose record is kept. An admin can reactivate them.
_Avoid_: Deleted, removed, blocked employee

**Username**:
The unique name an employee logs in with, regardless of letter case. It is distinct from the employee's display name.
_Avoid_: Login, email

**Session**:
The period during which an employee stays logged in on one device. An employee can have several at once.
_Avoid_: Token, login
