-- stock_movement is append-only (D-INV-01): corrections are compensating movements.
create trigger trg_stock_movement_immutable before update or delete on inventory.stock_movement
  for each row execute function platform.forbid_change();
call platform.restrict_app('inventory.stock_movement', 'APPEND_ONLY');
