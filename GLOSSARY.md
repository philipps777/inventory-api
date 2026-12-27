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

**Product**:
Something the shop keeps in stock, identified by its SKU and counted in exactly one unit.
_Avoid_: Item, good, article

**SKU**:
The unique code employees give a product, regardless of letter case. It is distinct from the product's name.
_Avoid_: Article, article number, product code, barcode

**Unit**:
What a product's quantity is measured in, such as pieces or kilograms.
_Avoid_: Measure, unit of measure, UOM

**Movement**:
A permanent record of one product's stock going up or down, and of the employee who recorded it. It is either a receipt or an issue.
_Avoid_: Transaction, operation, stock change

**Receipt**:
A movement that adds to a product's stock.
_Avoid_: Arrival, delivery, incoming, purchase

**Issue**:
A movement that takes from a product's stock for any reason, including sale, damage and loss.
_Avoid_: Write-off, expense, outgoing, shipment

**Note**:
Optional free text on a movement that explains it.
_Avoid_: Comment, reason, description

**Stock**:
How much of a product the shop has right now. It is never negative.
_Avoid_: Balance, remainder, inventory level

**Minimum stock**:
The level set for a product that marks when it needs reordering.
_Avoid_: Threshold, reorder point, safety stock

**Archived product**:
A product the shop no longer works with but whose record and movements are kept. It can be restored.
_Avoid_: Deleted, removed, deactivated product
